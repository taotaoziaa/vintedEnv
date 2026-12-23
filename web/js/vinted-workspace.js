/* Vinted 工作台：环境标签、内嵌视口入口、账号资料侧栏 */
(function () {
  "use strict";

  const el = (id) => document.getElementById(id);
  const esc = window.esc || ((value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch])));

  const state = {
    profiles: [],
    activeId: "",
    tabs: new Set(),
    search: "",
    allOpen: false,
    busy: new Set(),
    batch: { running: false, total: 0, done: 0, ok: 0, fail: 0 },
    engine: null,
    bound: false,
    refreshTimer: null,
    notesTimer: null,
    credVisible: false,
    credData: null,
  };

  const isRunning = (profile) => profile && profile.status === "running";
  const isError = (profile) => profile && ["crashed", "proxy_failed"].includes(profile.status);

  function currentProfile() {
    return state.profiles.find((profile) => profile.id === state.activeId) || null;
  }

  function log(message) {
    const node = el("vintedLog");
    if (node) node.textContent = message;
  }

  function displayName(profile) {
    return profile?.name || profile?.id || "未命名环境";
  }

  function accountEmail(profile) {
    return profile?.email_otp_address
      || profile?.email_profile_account
      || profile?.email_profile_name
      || "未绑定";
  }

  function accountPhone(profile) {
    return profile?.sms_phone || "未绑定";
  }

  function accountMeta(profile) {
    return [
      profile?.group?.name,
      profile?.proxy?.country,
      profile?.proxy?.exit_ip,
    ].filter(Boolean).join(" · ") || "未分组";
  }

  function statusLabel(profile) {
    if (!profile) return "—";
    if (isRunning(profile)) return "运行中";
    if (isError(profile)) return "异常";
    return "未运行";
  }

  function statusDot(profile) {
    if (isRunning(profile)) return "running";
    if (isError(profile)) return "error";
    return "";
  }

  function copyText(text, label) {
    if (!text || text === "—" || text === "未绑定") {
      toast("没有可复制的内容", true);
      return;
    }
    navigator.clipboard.writeText(text)
      .then(() => toast(`${label || "内容"}已复制`))
      .catch(() => toast("复制失败", true));
  }

  function renderTabs() {
    const bar = el("vintedTabs");
    if (!bar) return;
    const tabs = state.profiles.filter((profile) => state.tabs.has(profile.id));
    if (!tabs.length) {
      bar.innerHTML = '<span class="vinted-tab" style="cursor:default;opacity:.65">暂无已打开店铺</span>';
      return;
    }
    bar.innerHTML = tabs.map((profile) => `
      <button class="vinted-tab${profile.id === state.activeId ? " active" : ""}"
        type="button" role="tab" aria-selected="${profile.id === state.activeId}"
        data-vinted-tab="${esc(profile.id)}">
        <span class="vinted-dot ${statusDot(profile)}" aria-hidden="true"></span>
        <span class="vinted-tab-name">${esc(displayName(profile))}</span>
        <span class="vinted-tab-close" data-vinted-close="${esc(profile.id)}" title="关闭">×</span>
      </button>`).join("");
  }

  function filteredProfiles() {
    const query = state.search.trim().toLowerCase();
    if (!query) return state.profiles;
    return state.profiles.filter((profile) => {
      const haystack = [
        profile.name,
        profile.remark,
        profile.group?.name,
        profile.proxy?.exit_ip,
        profile.proxy?.country,
        profile.account_username,
        accountEmail(profile),
        accountPhone(profile),
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderEnvList() {
    const list = el("vintedEnvList");
    if (!list) return;
    const profiles = filteredProfiles();
    if (!profiles.length) {
      list.innerHTML = '<div style="padding:18px 10px;color:var(--dim);font-size:12px;text-align:center">没有匹配的环境</div>';
      return;
    }
    list.innerHTML = profiles.map((profile) => `
      <button type="button" class="vinted-env-item${profile.id === state.activeId ? " active" : ""}"
        data-vinted-select="${esc(profile.id)}">
        <span class="vinted-dot ${statusDot(profile)}" aria-hidden="true"></span>
        <span class="vinted-env-main">
          <span class="vinted-env-name">${esc(displayName(profile))}</span>
          <span class="vinted-env-meta">${esc(accountMeta(profile))}</span>
        </span>
        <span class="vinted-env-flag">${esc(profile.proxy?.country || "")}</span>
      </button>`).join("");
  }

  function renderAllGrid() {
    const grid = el("vintedAll");
    if (!grid) return;
    const profiles = filteredProfiles();
    if (!profiles.length) {
      grid.innerHTML = '<div style="padding:24px;color:var(--dim);font-size:12px;text-align:center">没有匹配的店铺</div>';
      return;
    }
    grid.innerHTML = profiles.map((profile) => `
      <button type="button" class="vinted-all-card" data-vinted-select="${esc(profile.id)}">
        <strong>${esc(displayName(profile))}</strong>
        <span>${esc(statusLabel(profile))} · ${esc(accountMeta(profile))}</span>
        <span>${esc(accountEmail(profile))}</span>
        <span>${esc(accountPhone(profile))}</span>
      </button>`).join("");
  }

  function renderStage() {
    const empty = el("vintedStageEmpty");
    const live = el("vintedStageLive");
    const all = el("vintedAll");
    if (!empty || !live || !all) return;

    if (state.allOpen) {
      empty.hidden = true;
      live.hidden = true;
      all.hidden = false;
      renderAllGrid();
      return;
    }

    all.hidden = true;
    const profile = currentProfile();
    if (!profile) {
      live.hidden = true;
      empty.hidden = false;
      empty.innerHTML = `
        <div class="vinted-stage-mark">V</div>
        <h2>选择一个环境</h2>
        <p>左侧点选店铺，或点「批量打开」。</p>`;
      return;
    }

    if (!isRunning(profile)) {
      live.hidden = true;
      empty.hidden = false;
      empty.innerHTML = `
        <div class="vinted-stage-mark">V</div>
        <h2>${esc(displayName(profile))}</h2>
        <p>环境未运行。打开后可在内嵌视口里操作 Vinted。</p>
        <button class="btn primary" type="button" data-vinted-open="${esc(profile.id)}">打开环境</button>`;
      return;
    }

    empty.hidden = true;
    live.hidden = false;
    el("vintedLiveName").textContent = displayName(profile);
    const inlineOpen = Boolean(document.querySelector("#vintedLiveHost #liveViewMask.inline-mode[open]"));
    el("vintedLiveSub").textContent = inlineOpen
      ? "内嵌视口运行中 · 外部窗口已收起"
      : ([
          profile.proxy?.country,
          profile.proxy?.exit_ip,
          profile.account_username,
        ].filter(Boolean).join(" · ") || "运行中");
    el("vintedPreviewTitle").textContent = displayName(profile);
  }

  function renderAccount() {
    const empty = el("vintedAccountEmpty");
    const body = el("vintedAccountBody");
    if (!empty || !body) return;
    const profile = currentProfile();
    if (!profile) {
      empty.hidden = false;
      body.hidden = true;
      return;
    }

    empty.hidden = true;
    body.hidden = false;
    el("vintedAccName").textContent = displayName(profile);
    el("vintedAccSub").textContent = accountMeta(profile);
    const badge = el("vintedAccStatus");
    badge.textContent = statusLabel(profile);
    badge.className = "vinted-badge" + (isRunning(profile) ? " running" : "");

    el("vintedAccEmail").textContent = accountEmail(profile);
    el("vintedAccPhone").textContent = accountPhone(profile);
    el("vintedAccTotp").textContent = profile.has_totp ? "已绑定，点获取" : "未绑定";

    if (!state.credVisible) {
      el("vintedAccPassword").textContent = "••••••";
      el("vintedCredBtn").textContent = "显示";
    }

    const notes = el("vintedNotes");
    if (document.activeElement !== notes) notes.value = profile.remark || "";
  }

  function renderStatus() {
    const running = state.profiles.filter(isRunning).length;
    el("vintedRunning").textContent = `运行 ${running}/${state.profiles.length}`;
    if (state.batch.running) {
      el("vintedBatch").textContent = `批量：${state.batch.done}/${state.batch.total} · 成功 ${state.batch.ok} · 失败 ${state.batch.fail}`;
    } else {
      el("vintedBatch").textContent = "批量：空闲";
    }
    const engine = state.engine?.chromium || {};
    const version = engine.version || state.engine?.engine || "";
    el("vintedEngine").textContent = version ? `引擎 ${version}` : "引擎就绪";
  }

  function renderAll() {
    renderTabs();
    renderEnvList();
    renderStage();
    renderAccount();
    renderStatus();
  }

  async function loadProfiles(silent = false) {
    try {
      const data = await api("/profiles?page_size=200&sort=last_opened&order=desc");
      state.profiles = data?.items || [];
      const runningIds = new Set(state.profiles.filter(isRunning).map((profile) => profile.id));
      for (const id of [...state.tabs]) {
        if (!runningIds.has(id)) state.tabs.delete(id);
      }
      if (runningIds.has(state.activeId)) state.tabs.add(state.activeId);
      if (!state.activeId || !state.profiles.some((profile) => profile.id === state.activeId)) {
        const firstRunning = state.profiles.find(isRunning);
        state.activeId = (firstRunning || state.profiles[0])?.id || "";
      }
      renderAll();
    } catch (error) {
      log(`加载环境失败：${error.message}`);
      if (!silent) toast(error.message, true);
    }
  }

  async function loadEngine() {
    try {
      state.engine = await api("/engine");
      renderStatus();
    } catch (_) {
      state.engine = null;
    }
  }

  function openInlineLive(id) {
    const host = el("vintedLiveHost");
    if (!host || !id || typeof window.openLiveViewport !== "function") return;
    window.openLiveViewport(id, host, { force: true });
    renderStage();
  }

  function selectProfile(id) {
    if (state.activeId !== id && typeof window.closeLiveViewport === "function") {
      window.closeLiveViewport();
    }
    state.activeId = id;
    state.allOpen = false;
    state.credVisible = false;
    state.credData = null;
    renderAll();
    if (isRunning(currentProfile())) {
      setTimeout(() => openInlineLive(id), 180);
    }
  }

  async function openProfile(id) {
    const profile = state.profiles.find((item) => item.id === id);
    if (!profile || state.busy.has(id)) return;
    state.busy.add(id);
    renderEnvList();
    log(`正在打开 ${displayName(profile)}…`);
    try {
      await api(`/profiles/${encodeURIComponent(id)}/launch`, { method: "POST" });
      state.tabs.add(id);
      state.activeId = id;
      log(`${displayName(profile)} 已打开`);
      await loadProfiles(true);
      if (isRunning(state.profiles.find((item) => item.id === id))) {
        setTimeout(() => openInlineLive(id), 700);
      }
    } catch (error) {
      log(`打开失败：${error.message}`);
      toast(error.message, true);
    } finally {
      state.busy.delete(id);
      renderAll();
    }
  }

  async function closeProfile(id) {
    const profile = state.profiles.find((item) => item.id === id);
    if (!profile || state.busy.has(id)) return;
    if (state.activeId === id && typeof window.closeLiveViewport === "function") {
      window.closeLiveViewport();
    }
    state.busy.add(id);
    renderTabs();
    try {
      await api(`/profiles/${encodeURIComponent(id)}/stop`, { method: "POST" });
      state.tabs.delete(id);
      if (state.activeId === id) {
        const next = state.profiles.find((item) => item.id !== id && isRunning(item));
        state.activeId = next?.id || "";
      }
      log(`${displayName(profile)} 已关闭`);
      await loadProfiles(true);
    } catch (error) {
      log(`关闭失败：${error.message}`);
      toast(error.message, true);
    } finally {
      state.busy.delete(id);
      renderAll();
    }
  }

  async function batchOpen() {
    if (state.batch.running) {
      toast("批量任务正在进行");
      return;
    }
    const targets = filteredProfiles().filter((profile) => !isRunning(profile));
    if (!targets.length) {
      toast("没有未运行的环境");
      return;
    }
    if (!confirm(`将依次打开 ${targets.length} 个未运行环境，继续？`)) return;

    state.batch = { running: true, total: targets.length, done: 0, ok: 0, fail: 0 };
    renderStatus();
    for (const profile of targets) {
      state.batch.done += 1;
      renderStatus();
      log(`批量打开 ${state.batch.done}/${state.batch.total}：${displayName(profile)}`);
      try {
        await api(`/profiles/${encodeURIComponent(profile.id)}/launch`, { method: "POST" });
        state.batch.ok += 1;
        state.tabs.add(profile.id);
        state.activeId = profile.id;
        await loadProfiles(true);
      } catch (error) {
        state.batch.fail += 1;
        log(`失败 ${displayName(profile)}：${error.message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    state.batch.running = false;
    renderStatus();
    log(`批量完成：成功 ${state.batch.ok}，失败 ${state.batch.fail}`);
    toast(`批量完成：成功 ${state.batch.ok}，失败 ${state.batch.fail}`);
  }

  async function showTotp() {
    const profile = currentProfile();
    if (!profile) return;
    try {
      const data = await api(`/profiles/${encodeURIComponent(profile.id)}/totp`);
      const code = data?.code || "—";
      const remaining = data?.remaining_seconds;
      el("vintedAccTotp").textContent = remaining != null ? `${code}（${remaining}s）` : code;
      if (code && code !== "—") navigator.clipboard.writeText(code).catch(() => {});
      toast(`2FA：${code}`);
    } catch (error) {
      el("vintedAccTotp").textContent = error.message;
      toast(error.message, true);
    }
  }

  async function toggleCredentials() {
    const profile = currentProfile();
    if (!profile) return;
    if (state.credVisible) {
      state.credVisible = false;
      state.credData = null;
      el("vintedAccPassword").textContent = "••••••";
      el("vintedCredBtn").textContent = "显示";
      return;
    }
    try {
      const data = await api(`/profiles/${encodeURIComponent(profile.id)}/credentials`);
      state.credData = data;
      state.credVisible = true;
      const username = data?.account_username || profile.account_username || "—";
      const password = data?.account_password || "未保存";
      el("vintedAccPassword").textContent = `${username} / ${password}`;
      el("vintedAccPassword").title = "点击复制密码";
      el("vintedCredBtn").textContent = "隐藏";
    } catch (error) {
      toast(error.message, true);
    }
  }

  function saveNotes() {
    const profile = currentProfile();
    if (!profile) return;
    clearTimeout(state.notesTimer);
    state.notesTimer = setTimeout(async () => {
      const remark = el("vintedNotes").value;
      try {
        await api(`/profiles/${encodeURIComponent(profile.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ remark }),
        });
        profile.remark = remark;
        log("备注已保存");
      } catch (error) {
        log(`备注保存失败：${error.message}`);
        toast(`备注保存失败：${error.message}`, true);
      }
    }, 600);
  }

  function bindEvents() {
    if (state.bound) return;
    state.bound = true;

    el("vintedSearch")?.addEventListener("input", (event) => {
      state.search = event.target.value || "";
      renderEnvList();
      if (state.allOpen) renderAllGrid();
    });

    el("vintedEnvList")?.addEventListener("click", (event) => {
      const target = event.target.closest("[data-vinted-select]");
      if (target) selectProfile(target.dataset.vintedSelect);
    });

    el("vintedTabs")?.addEventListener("click", (event) => {
      const close = event.target.closest("[data-vinted-close]");
      if (close) {
        event.stopPropagation();
        closeProfile(close.dataset.vintedClose);
        return;
      }
      const tab = event.target.closest("[data-vinted-tab]");
      if (tab) selectProfile(tab.dataset.vintedTab);
    });

    el("vintedAll")?.addEventListener("click", (event) => {
      const target = event.target.closest("[data-vinted-select]");
      if (target) selectProfile(target.dataset.vintedSelect);
    });

    el("vintedStage")?.addEventListener("click", (event) => {
      const open = event.target.closest("[data-vinted-open]");
      if (open) openProfile(open.dataset.vintedOpen);
    });

    el("vintedBatchBtn")?.addEventListener("click", batchOpen);
    el("vintedAllBtn")?.addEventListener("click", () => {
      state.allOpen = !state.allOpen;
      el("vintedAllBtn").textContent = state.allOpen ? "返回当前" : "全部店铺";
      renderStage();
    });
    el("vintedNewBtn")?.addEventListener("click", () => {
      go("windows");
      setTimeout(() => {
        document.querySelector('[data-action="create"]')?.click();
      }, 120);
    });

    el("vintedLiveOpen")?.addEventListener("click", () => {
      if (state.activeId) {
        openInlineLive(state.activeId);
      } else {
        toast("当前环境没有可用的内嵌视口", true);
      }
    });
    el("vintedLiveStop")?.addEventListener("click", () => {
      if (state.activeId) closeProfile(state.activeId);
    });

    el("vintedCopyEmail")?.addEventListener("click", () => copyText(el("vintedAccEmail").textContent, "邮箱"));
    el("vintedCopyPhone")?.addEventListener("click", () => copyText(el("vintedAccPhone").textContent, "号码"));
    el("vintedTotpBtn")?.addEventListener("click", showTotp);
    el("vintedCredBtn")?.addEventListener("click", toggleCredentials);
    el("vintedAccPassword")?.addEventListener("click", () => {
      if (state.credData?.account_password) {
        copyText(state.credData.account_password, "密码");
      }
    });
    el("vintedNotes")?.addEventListener("input", saveNotes);
  }

  function open() {
    bindEvents();
    loadEngine();
    loadProfiles();
    if (!state.refreshTimer) {
      state.refreshTimer = setInterval(() => {
        if (el("page-vinted")?.classList.contains("active")) loadProfiles(true);
      }, 15_000);
    }
  }

  function leave() {
    if (typeof window.closeLiveViewport === "function") {
      window.closeLiveViewport();
    }
    if (state.refreshTimer) {
      clearInterval(state.refreshTimer);
      state.refreshTimer = null;
    }
  }

  window.addEventListener("moltskin:live-closed", () => {
    if (el("page-vinted")?.classList.contains("active")) renderStage();
  });

  window.registerPageHooks?.("vinted", { open, leave });
  if (location.hash === "#/vinted") open();
})();
