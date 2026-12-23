/* 左侧环境列表：把浏览器窗口页的环境名从表格移到主导航下方 */
(function () {
  "use strict";

  const ui = { search: "", filter: "all", activeId: "" };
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
        <span class="side-env-dot ${running ? "running" : error ? "error" : ""}" aria-hidden="true"></span>
        <span class="side-env-seq">${esc(seq)}</span>
        <span class="side-env-main"><b>${esc(profile.name)}</b><small>${esc(sub)}</small></span>
        <button class="side-env-more" type="button" data-side-env-menu="${esc(profile.id)}" title="更多操作" aria-label="更多操作">⋯</button>
      </div>`;
    }).join("");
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
