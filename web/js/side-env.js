/* 左侧环境列表：把浏览器窗口页的环境名从表格移到主导航下方 */
(function () {
  "use strict";

  const ui = { search: "", filter: "all", activeId: "", selected: new Set() };
  const byId = (id) => document.getElementById(id);
  const esc = window.esc || ((value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch])));

  function allProfiles() {
    try {
      const rows = state.profiles || [];
      return rows.filter((profile) => !(typeof isPersonalBrowser === "function" && isPersonalBrowser(profile)));
    } catch (_) {
      return [];
    }
  }

  function visibleProfiles() {
    let rows = allProfiles();
    if (ui.filter === "running") rows = rows.filter((profile) => profile.status === "running");
    else if (ui.filter === "stopped") rows = rows.filter((profile) => profile.status !== "running");
    const query = ui.search.trim().toLowerCase();
    if (query) {
      rows = rows.filter((profile) => [
        profile.name,
        profile.remark,
        profile.account_username,
        profile.proxy?.country,
        profile.proxy?.exit_ip,
      ].join(" ").toLowerCase().includes(query));
    }
    if (typeof orderedProfilesList === "function") {
      try { rows = orderedProfilesList(rows); } catch (_) {}
    }
    return rows;
  }

  function render() {
    const list = byId("sideEnvList");
    if (!list) return;
    const total = allProfiles().length;
    byId("sideEnvCount").textContent = String(total);
    const rows = visibleProfiles();
    if (!rows.length) {
      list.innerHTML = '<div class="side-env-empty">没有匹配的环境</div>';
      syncActions();
      return;
    }
    list.innerHTML = rows.map((profile) => {
      const running = profile.status === "running";
      const error = profile.status === "crashed" || profile.status === "proxy_failed";
      const seq = typeof profileSeq === "function" ? profileSeq(profile.id) : "";
      const sub = [
        profile.group?.name,
        profile.proxy?.country,
        profile.proxy?.exit_ip,
      ].filter(Boolean).join(" · ") || "未分组";
      return `<div class="side-env-item${profile.id === ui.activeId ? " active" : ""}" data-side-env="${esc(profile.id)}" role="button" tabindex="0">
        <input class="side-env-check" type="checkbox" data-side-env-check="${esc(profile.id)}"${ui.selected.has(profile.id) ? " checked" : ""} aria-label="选择 ${esc(profile.name)}">
        <span class="side-env-dot ${running ? "running" : error ? "error" : ""}" aria-hidden="true"></span>
        <span class="side-env-seq">${esc(seq)}</span>
        <span class="side-env-main"><b>${esc(profile.name)}</b><small>${esc(sub)}</small></span>
        <button class="side-env-more" type="button" data-side-env-menu="${esc(profile.id)}" title="更多操作" aria-label="更多操作">⋯</button>
      </div>`;
    }).join("");
    syncActions();
  }

  function syncActions() {
    const rows = visibleProfiles();
    const known = new Set(allProfiles().map((profile) => profile.id));
    for (const id of [...ui.selected]) {
      if (!known.has(id)) ui.selected.delete(id);
    }
    const selectedVisible = rows.filter((profile) => ui.selected.has(profile.id));
    const allBox = byId("sideEnvSelectAll");
    if (allBox) {
      allBox.checked = rows.length > 0 && selectedVisible.length === rows.length;
      allBox.indeterminate = selectedVisible.length > 0 && selectedVisible.length < rows.length;
    }
    const count = byId("sideEnvSelCount");
    if (count) count.textContent = `已选 ${selectedVisible.length}`;
    const openSel = byId("sideEnvOpenSel");
    const openAll = byId("sideEnvOpenAll");
    if (launchBatch) {
      if (openSel) openSel.disabled = true;
      if (openAll) openAll.disabled = true;
      return;
    }
    if (openSel) openSel.disabled = selectedVisible.length === 0;
    if (openAll) {
      const pending = rows.filter((profile) => profile.status !== "running").length;
      openAll.disabled = pending === 0;
      openAll.title = pending ? `选中当前列表 ${pending} 个未运行的环境并全部打开` : "当前列表都已打开";
    }
  }

  let launchBatch = null;

  function showLaunchProgress(batch) {
    const wrap = byId("sideEnvProgress");
    if (!wrap) return;
    wrap.hidden = false;
    const pct = batch.total ? Math.round((batch.done / batch.total) * 100) : 0;
    const fill = byId("sideEnvProgressFill");
    if (fill) fill.style.width = pct + "%";
    const text = byId("sideEnvProgressText");
    if (text) {
      text.textContent = `启动中 ${batch.done}/${batch.total} · 成功 ${batch.ok}${batch.failed ? ` · 失败 ${batch.failed}` : ""}`;
    }
    const openSel = byId("sideEnvOpenSel");
    const openAll = byId("sideEnvOpenAll");
    if (openSel) openSel.disabled = true;
    if (openAll) openAll.disabled = true;
  }

  function hideLaunchProgress() {
    const wrap = byId("sideEnvProgress");
    if (wrap) wrap.hidden = true;
    syncActions();
  }

  async function launchProfiles(ids) {
    if (launchBatch) return toast("正在批量启动，请稍候", true);
    const running = new Set(allProfiles().filter((profile) => profile.status === "running").map((profile) => profile.id));
    const targets = ids.filter((id) => !running.has(id));
    if (!targets.length) return toast("所选环境已经全部打开", true);
    if (targets.length >= 4 && typeof askConfirm === "function") {
      const ok = await askConfirm({
        title: "批量打开环境",
        text: `将同时打开 <b>${targets.length}</b> 个环境，每个都会占用内存和代理连接，确定继续？`,
        okText: "全部打开",
      });
      if (!ok) return;
    }
    const batch = { total: targets.length, done: 0, ok: 0, failed: 0, firstId: "", cancelled: false };
    launchBatch = batch;
    const cancelBtn = byId("sideEnvProgressCancel");
    if (cancelBtn) {
      cancelBtn.disabled = false;
      cancelBtn.textContent = "取消";
    }
    const queue = [...targets];
    ui.selected.clear();
    render();
    showLaunchProgress(batch);
    const workerCount = Math.min(4, queue.length);
    const worker = async () => {
      while (queue.length && !batch.cancelled) {
        const id = queue.shift();
        try {
          await api(`/profiles/${encodeURIComponent(id)}/launch`, {
            method: "POST",
            body: JSON.stringify({ temporary_headless: true }),
          });
          batch.ok += 1;
          if (!batch.firstId) batch.firstId = id;
        } catch (_) {
          batch.failed += 1;
        }
        batch.done += 1;
        showLaunchProgress(batch);
      }
    };
    await Promise.all(Array.from({ length: workerCount }, worker));
    launchBatch = null;
    const skipped = batch.total - batch.done;
    try {
      await refresh();
    } catch (_) {}
    hideLaunchProgress();
    toast(
      `打开完成：成功 ${batch.ok}${batch.failed ? `，失败 ${batch.failed}` : ""}${skipped ? `，已取消 ${skipped}` : ""}`,
      batch.failed > 0,
    );
    if (batch.firstId && typeof openWindowsInlineView === "function") openWindowsInlineView(batch.firstId);
    render();
  }

  function openProfile(profileId) {
    const profile = allProfiles().find((item) => item.id === profileId);
    if (!profile) return;
    ui.activeId = profileId;
    render();
    if (profile.status === "running") {
      if (typeof openWindowsInlineView === "function") openWindowsInlineView(profileId);
      else if (typeof openLiveViewport === "function") openLiveViewport(profileId);
      return;
    }
    if (typeof startProfile === "function") startProfile(profileId);
  }

  byId("sideEnvSearch")?.addEventListener("input", (event) => {
    ui.search = event.target.value || "";
    render();
  });

  document.querySelectorAll("[data-side-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-side-filter]").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      ui.filter = button.dataset.sideFilter || "all";
      render();
    });
  });

  byId("sideEnvList")?.addEventListener("click", (event) => {
    if (event.target.closest("[data-side-env-check]")) return;
    const menu = event.target.closest("[data-side-env-menu]");
    if (menu) {
      event.stopPropagation();
      if (typeof openRowMenu === "function") openRowMenu(menu, menu.dataset.sideEnvMenu);
      return;
    }
    const item = event.target.closest("[data-side-env]");
    if (item) openProfile(item.dataset.sideEnv);
  });

  byId("sideEnvList")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const item = event.target.closest("[data-side-env]");
    if (!item || event.target.closest("[data-side-env-menu]")) return;
    event.preventDefault();
    openProfile(item.dataset.sideEnv);
  });

  byId("sideEnvList")?.addEventListener("change", (event) => {
    const box = event.target.closest("[data-side-env-check]");
    if (!box) return;
    const id = box.dataset.sideEnvCheck;
    if (box.checked) ui.selected.add(id);
    else ui.selected.delete(id);
    syncActions();
  });

  byId("sideEnvSelectAll")?.addEventListener("change", (event) => {
    const rows = visibleProfiles();
    if (event.target.checked) rows.forEach((profile) => ui.selected.add(profile.id));
    else rows.forEach((profile) => ui.selected.delete(profile.id));
    render();
  });

  byId("sideEnvOpenSel")?.addEventListener("click", () => {
    launchProfiles(visibleProfiles().filter((profile) => ui.selected.has(profile.id)).map((profile) => profile.id));
  });

  byId("sideEnvOpenAll")?.addEventListener("click", () => {
    const rows = visibleProfiles();
    if (!rows.length) return toast("当前列表没有环境", true);
    rows.forEach((profile) => ui.selected.add(profile.id));
    render();
    launchProfiles(rows.map((profile) => profile.id));
  });

  byId("sideEnvProgressCancel")?.addEventListener("click", () => {
    if (!launchBatch?.cancelled) {
      if (launchBatch) launchBatch.cancelled = true;
      const btn = byId("sideEnvProgressCancel");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "取消中…";
      }
    }
  });

  byId("sideEnvCollapse")?.addEventListener("click", () => {
    byId("sideEnvPanel")?.classList.toggle("collapsed");
  });

  window.renderSideEnvList = render;

  const rows = byId("rows");
  if (rows && typeof MutationObserver === "function") {
    new MutationObserver(() => render()).observe(rows, { childList: true });
  }
  window.addEventListener("load", () => setTimeout(render, 300));
})();
