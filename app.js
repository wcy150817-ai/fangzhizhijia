(() => {
  const state = {
    cfg: null,
    meta: null,
    allRows: [],
    filtered: [],
    q: "",
    prov: "",
    city: "",
    region: "",
    dynasty: "",
    fzType: "",
    sort: "default",
    page: 1,
    pageSize: 28,
    bag: new Map(), // skuNum -> record
    lastOrderText: "",
    tradDict: new Map(),
  };

  const VARIANT_MAP = {
    湻: "淳",
    颖: "颍",
    邱: "丘",
    鉅: "巨",
    钜: "巨",
    濬: "浚",
    霑: "沾",
    榖: "谷",
    澂: "澄",
    蘄: "蕲",
    崑: "昆",
    鄠: "户",
    嫰: "嫩",
    槁: "藁",
    锺: "钟",
    裡: "里",
    峯: "峰",
    谿: "溪",
    餘: "余",
    馀: "余",
  };

  const STORAGE_FILTER_KEY = "zpfz_fangzhi_filter_v1";
  const SHARED_COOKIE_KEY = "zpfz_list_v2";
  const SHARED_LS_KEY = "zpfz_shared_list_v2";

  const $ = (id) => document.getElementById(id);

  function readSharedCookie() {
    try {
      const m = document.cookie.match(/(?:^|;\s*)zpfz_list_v2=([^;]*)/);
      if (!m) return null;
      const arr = JSON.parse(decodeURIComponent(m[1]));
      return Array.isArray(arr) ? arr : null;
    } catch {
      return null;
    }
  }

  function readLocalSharedMap() {
    const map = new Map();
    let list = [];
    try {
      const raw = localStorage.getItem(SHARED_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          list = parsed;
          for (const it of parsed) {
            if (it && it.k) {
              map.set(String(it.k), { k: String(it.k), t: String(it.t || ""), l: String(it.l || "") });
            }
          }
        }
      }
    } catch {}
    return { map, list };
  }

  function saveBagToStorage() {
    const clean = Array.from(state.bag.values())
      .filter((x) => x && x.k)
      .slice(0, 30)
      .map((x) => ({ k: String(x.k || ""), t: String(x.t || ""), l: String(x.l || "") }));
    try {
      localStorage.setItem(SHARED_LS_KEY, JSON.stringify(clean));
    } catch {}
    try {
      const compact = clean.map((x) => ({
        k: x.k,
        t: x.t.slice(0, 14),
        l: x.l.slice(0, 8),
      }));
      let idx = 0;
      while (idx < compact.length && encodeURIComponent(JSON.stringify(compact)).length > 3400) {
        compact[idx] = { k: compact[idx].k, t: compact[idx].t.slice(0, 5) };
        idx++;
      }
      idx = 0;
      while (idx < compact.length && encodeURIComponent(JSON.stringify(compact)).length > 3400) {
        compact[idx] = { k: compact[idx].k };
        idx++;
      }
      while (compact.length > 1 && encodeURIComponent(JSON.stringify(compact)).length > 3400) {
        compact.shift();
      }
      const enc = encodeURIComponent(JSON.stringify(compact));
      const host = window.location.hostname;
      const domPart = host.endsWith("zupufangzhi.com") ? "; Domain=.zupufangzhi.com" : "";
      document.cookie = `${SHARED_COOKIE_KEY}=${enc}; Path=/; Max-Age=2592000; SameSite=Lax${domPart}`;
    } catch {}
  }

  function loadBagFromStorage() {
    state.bag.clear();
    const ck = readSharedCookie();
    const { map, list } = readLocalSharedMap();
    let finalArr = [];
    if (ck === null) {
      finalArr = list
        .filter((it) => it && it.k)
        .slice(0, 30)
        .map((it) => ({ k: String(it.k), t: String(it.t || ""), l: String(it.l || "") }));
    } else if (ck.length === 0) {
      try {
        localStorage.setItem(SHARED_LS_KEY, "[]");
      } catch {}
      finalArr = [];
    } else {
      const seen = new Set();
      for (const item of ck) {
        if (!item || !item.k) continue;
        const k = String(item.k);
        if (seen.has(k)) continue;
        seen.add(k);
        const loc = map.get(k);
        const ckT = String(item.t || "");
        const ckL = String(item.l || "");
        const bestT = loc && loc.t && loc.t.length >= ckT.length ? loc.t : (ckT || k);
        const bestL = loc && loc.l && loc.l.length >= ckL.length ? loc.l : ckL;
        finalArr.push({ k, t: bestT, l: bestL });
      }
      finalArr = finalArr.slice(0, 30);
      try {
        localStorage.setItem(SHARED_LS_KEY, JSON.stringify(finalArr));
      } catch {}
    }
    for (const it of finalArr) {
      state.bag.set(it.k, it);
    }
  }

  function saveFiltersToStorage() {
    try {
      const payload = {
        prov: state.prov,
        city: state.city,
        region: state.region,
        dynasty: state.dynasty,
        fzType: state.fzType,
        q: state.q,
        sort: state.sort,
        page: state.page,
      };
      const hasAny = Boolean(
        payload.prov ||
          payload.city ||
          payload.region ||
          payload.dynasty ||
          payload.fzType ||
          (payload.q && payload.q.trim()) ||
          payload.sort !== "default" ||
          payload.page > 1
      );
      if (hasAny) localStorage.setItem(STORAGE_FILTER_KEY, JSON.stringify(payload));
      else localStorage.removeItem(STORAGE_FILTER_KEY);
    } catch {}
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtSku(num) {
    return "FZ-" + String(num).padStart(5, "0");
  }

  function normSearchText(str) {
    let s = String(str || "").trim().toLowerCase();
    s = s.replace(/盩厔/g, "周至");
    let out = "";
    for (const ch of s) {
      const c1 = state.tradDict.get(ch) || ch;
      out += VARIANT_MAP[c1] || c1;
    }
    return out;
  }

  async function copyStr(str) {
    try {
      await navigator.clipboard.writeText(str);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = str;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
  }

  function stampForType(typeName) {
    if (typeName.includes("省志") || typeName.includes("通志")) return { txt: "通志", cls: "stamp-tong" };
    if (typeName.includes("府志") || typeName.includes("州厅")) return { txt: "府州", cls: "stamp-fu" };
    if (typeName.includes("乡土")) return { txt: "乡土", cls: "" };
    if (typeName.includes("合订")) return { txt: "合订", cls: "stamp-fu" };
    if (typeName.includes("专志") || typeName.includes("山水")) return { txt: "专志", cls: "" };
    return { txt: "县志", cls: "" };
  }

  function applyFilters(resetPage = true) {
    if (resetPage) state.page = 1;
    const provs = state.meta.provinces;
    const dyns = state.meta.dynasties;
    const types = state.meta.types;

    const qNorm = normSearchText(state.q);
    const tokens = qNorm ? qNorm.split(/[\s,，、·/]+/).filter(Boolean) : [];

    const out = [];
    for (const r of state.allRows) {
      const pName = provs[r[2]]?.name || "";
      const dName = dyns[r[5]]?.name || "";
      const tName = types[r[6]]?.name || "";

      if (state.prov && pName !== state.prov) continue;
      if (state.city && r[14] !== state.city) continue;
      if (state.region && r[3] !== state.region) continue;
      if (state.dynasty && dName !== state.dynasty) continue;
      if (state.fzType && tName !== state.fzType) continue;

      if (tokens.length) {
        const hay = r._normHay;
        let ok = true;
        for (const tk of tokens) {
          if (!hay.includes(tk)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      }
      out.push(r);
    }

    if (state.sort === "files_desc") {
      out.sort((a, b) => b[8] - a[8] || b[12] - a[12]);
    } else if (state.sort === "size_desc") {
      out.sort((a, b) => b[12] - a[12]);
    } else if (state.sort === "title_asc") {
      out.sort((a, b) => a[1].localeCompare(b[1], "zh-CN"));
    }

    state.filtered = out;
    renderProvPills();
    renderRegionFacets();
    renderProvLore();
    renderBooks();
    syncUrlParams();
    updateResetVisibility();
  }

  function updateResetVisibility() {
    const hasAny = Boolean(state.q || state.prov || state.city || state.region || state.dynasty || state.fzType);
    $("resetBtn").style.display = hasAny ? "inline-block" : "none";
    $("clearAllFilterBtn").style.display = hasAny ? "inline-flex" : "none";
  }

  function syncUrlParams() {
    const sp = new URLSearchParams();
    if (state.prov) sp.set("prov", state.prov);
    if (state.city) sp.set("city", state.city);
    if (state.region) sp.set("region", state.region);
    if (state.dynasty) sp.set("era", state.dynasty);
    if (state.fzType) sp.set("type", state.fzType);
    if (state.q) sp.set("q", state.q);
    if (state.sort && state.sort !== "default") sp.set("sort", state.sort);
    if (state.page > 1) sp.set("page", String(state.page));
    const qs = sp.toString();
    const newUrl = window.location.pathname + (qs ? `?${qs}` : "");
    window.history.replaceState(null, "", newUrl);
    saveFiltersToStorage();
  }

  function renderProvPills() {
    const box = $("provPills");
    const displayProvs = [...state.meta.provinces]
      .filter((p) => p.count > 0)
      .sort((a, b) => (Boolean(b.slug) - Boolean(a.slug)) || (b.count - a.count));
    box.innerHTML = displayProvs
      .map((p) => {
        const active = state.prov === p.name ? "active" : "";
        return `<button type="button" class="pill-btn ${active}" data-prov="${esc(p.name)}">
          <span>${esc(p.name)}</span><small>${p.count}</small>
        </button>`;
      })
      .join("");
  }

  function renderRegionFacets() {
    const wrap = $("regionFacetWrap");
    const box = $("regionPills");
    const selCity = $("selCity");
    if (!state.prov) {
      wrap.style.display = "none";
      selCity.innerHTML = '<option value="">不限地市</option>';
      return;
    }
    const provIdx = state.meta.provinces.findIndex((p) => p.name === state.prov);
    const cityCnt = new Map();
    const countyCnt = new Map();
    for (const r of state.allRows) {
      if (r[2] !== provIdx) continue;
      if (r[14]) cityCnt.set(r[14], (cityCnt.get(r[14]) || 0) + 1);
      if (state.city && r[14] === state.city && r[15]) countyCnt.set(r[3], (countyCnt.get(r[3]) || 0) + 1);
    }
    const cities = Array.from(cityCnt.entries()).sort((a, b) => b[1] - a[1]);
    selCity.innerHTML =
      '<option value="">不限地市</option>' +
      cities.map(([c, n]) => `<option value="${esc(c)}" ${state.city === c ? "selected" : ""}>${esc(c)} (${n})</option>`).join("");

    if (!cities.length) {
      wrap.style.display = "none";
      return;
    }
    wrap.style.display = "flex";
    let html =
      `<button type="button" class="pill-btn ${!state.city ? "active" : ""}" data-city="">全部${esc(state.prov)}</button>` +
      cities
        .slice(0, 30)
        .map(([c, n]) => `<button type="button" class="pill-btn ${state.city === c ? "active" : ""}" data-city="${esc(c)}"><span>${esc(c)}</span><small>${n}</small></button>`)
        .join("");
    if (state.city && countyCnt.size) {
      html +=
        `<span style="flex-basis:100%;height:0;"></span><span class="sub-facet-lbl">${esc(state.city)}下辖：</span>` +
        `<button type="button" class="pill-btn ${!state.region ? "active" : ""}" data-region="">全部</button>` +
        Array.from(countyCnt.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([reg, n]) => `<button type="button" class="pill-btn ${state.region === reg ? "active" : ""}" data-region="${esc(reg)}"><span>${esc(reg.replace(/^.*· /, ""))}</span><small>${n}</small></button>`)
          .join("");
    }
    box.innerHTML = html;
  }

  function renderProvLore() {
    const box = $("provLoreBox");
    if (!state.prov || !state.meta.prov_lore?.[state.prov]) {
      box.style.display = "none";
      return;
    }
    const lore = state.meta.prov_lore[state.prov];
    const pObj = state.meta.provinces.find((x) => x.name === state.prov);
    const cnt = pObj ? pObj.count : state.filtered.length;
    box.style.display = "block";
    box.innerHTML = `
      <div class="lore-badge-row">
        <div class="lore-big-seal">${esc(state.prov.slice(0, 2))}</div>
        <div style="flex:1;">
          <div style="font-size:12px;color:var(--cinnabar);font-weight:700;">${esc(lore.alias || "历代地方旧志索引")} · 本省收录书目 ${cnt} 部</div>
          <h2 style="font-size:18px;margin:2px 0 4px;">${esc(state.prov)}古籍方志书目导览</h2>
          <p style="font-size:13px;color:var(--ink-mid);">${esc(lore.intro)}</p>
        </div>
      </div>
      <div class="lore-meta-grid">
        <div><strong>📚 代表名志：</strong>${esc(lore.highlights)}</div>
        <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
          ${lore.slug ? `<a href="${esc(lore.slug)}" class="ghost-btn" style="text-decoration:none;">进入${esc(state.prov)}独立目录页 →</a>` : ""}
          <button type="button" class="btn-wx" id="provBundleBtn" data-prov-bundle="${esc(state.prov)}">
            💬 委托代找【${esc(state.prov)}】相关地方旧志
          </button>
        </div>
      </div>
    `;
  }

  function renderBooks() {
    const total = state.filtered.length;
    const conds = [];
    if (state.prov) conds.push(state.prov);
    if (state.city) conds.push(state.city);
    if (state.region) conds.push(state.region.replace(/^.*· /, ""));
    if (state.dynasty) conds.push(state.dynasty);
    if (state.fzType) conds.push(state.fzType);
    if (state.q) conds.push(`“${state.q}”`);

    const prefix = conds.length ? `当前筛选（${conds.join(" · ")}）：` : "全部收录目录：";
    $("resultStatus").innerHTML = `${prefix}共匹配 <strong style="color:var(--cinnabar);">${total.toLocaleString()}</strong> 部古籍方志书目`;

    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    $("pageLabel").textContent = `第 ${state.page} / ${totalPages} 页`;
    $("prevBtn").disabled = state.page <= 1;
    $("nextBtn").disabled = state.page >= totalPages;

    const grid = $("bookGrid");
    if (!total) {
      grid.innerHTML = `
        <div class="box-card" style="grid-column:1/-1;text-align:center;padding:36px 20px;">
          <h3 style="font-size:16px;margin-bottom:6px;">暂未匹配到完全一致的书目名称</h3>
          <p style="font-size:13px;color:var(--ink-mid);margin-bottom:14px;">
            提示：许多县在清代或民国使用旧称（如阳新=兴国州、辛集=束鹿、周至=盩厔），或收录于上级《府志》《通志》中。建议点选【所属省份】浏览全目录，或联系人工检索客服协助核查线索！
          </p>
          <button type="button" class="btn-wx" id="emptyAskWxBtn">💬 发县名委托人工代查目录</button>
        </div>
      `;
      return;
    }

    const start = (state.page - 1) * state.pageSize;
    const slice = state.filtered.slice(start, start + state.pageSize);
    const provs = state.meta.provinces;
    const types = state.meta.types;
    const fmts = state.meta.formats;

    grid.innerHTML = slice
      .map((r) => {
        const sku = fmtSku(r[0]);
        const title = r[1];
        const pName = provs[r[2]]?.name || "";
        const reg = r[3];
        const loc = reg && reg !== pName ? `${pName} · ${reg}` : pName;
        const era = r[4];
        const tName = types[r[6]]?.name || "方志";
        const fmt = fmts[r[7]]?.name || "PDF";
        const fc = r[8];
        const sz = r[9];
        const note = r[11];
        const st = stampForType(tName);
        const inBag = state.bag.has(sku);

        const badges = [];
        if (loc) badges.push(`<span class="b-tag loc">📍 ${esc(loc)}</span>`);
        if (era) badges.push(`<span class="b-tag era">${esc(era)}</span>`);
        badges.push(`<span class="b-tag">${esc(tName)}</span>`);
        badges.push(`<span class="b-tag">📄 ${esc(fmt)} · ${fc}册/件 (${esc(sz)})</span>`);
        if (note) badges.push(`<span class="b-tag">${esc(note)}</span>`);

        return `<article class="book-card">
          <div class="card-top">
            <div class="type-stamp ${st.cls}">${esc(st.txt)}</div>
            <div class="book-main">
              <div class="book-sku">索引编号 ${esc(sku)}</div>
              <h3 class="book-name">${esc(title)}</h3>
              <div class="book-badges">${badges.join("")}</div>
            </div>
          </div>
          <div class="card-foot">
            <div class="price-wrap">
              <span class="service-tag">书目可核查</span>
            </div>
            <div class="card-btns">
              <button type="button" class="btn-bag ${inBag ? "in-bag" : ""}" data-bag-sku="${r[0]}">
                ${inBag ? "✓ 已待查" : "+ 待查"}
              </button>
              <button type="button" class="btn-wx" data-buy-sku="${r[0]}">💬 委托代找</button>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderBagBar() {
    const cnt = state.bag.size;
    const bar = $("bagBar");
    if (!cnt) {
      bar.classList.remove("visible");
      return;
    }
    bar.classList.add("visible");
    $("bagCount").textContent = String(cnt);
  }

  async function openWechatModal(orderText) {
    state.lastOrderText = orderText;
    await copyStr(orderText);

    const wx = state.cfg?.wechat || {};
    const mode = wx.mode || "both";
    const kfUrl = (wx.kf_url || "").trim();

    $("wxOrderPreview").textContent = orderText;
    $("wxIdText").textContent = wx.wechat_id || "keyokeyo456";
    $("wxQrImg").src = wx.qr_image || "./assets/wechat-qr.jpg";
    $("wxQrImg").parentElement.style.display = (!wx.qr_image || /wechat-qr\.svg/.test(wx.qr_image)) ? "none" : "";
    $("wxWorkTime").textContent = wx.work_time || "每日 08:30 - 23:30 人工检索响应";
    $("wxCopiedBanner").textContent =
      "✅ 已自动复制您选中的方志编号与书名！打开微信直接「粘贴」发送即可委托人工核查版本与代找线索。";

    const kfBtn = $("wxKfDirectBtn");
    const pBlock = $("wxPersonalBlock");
    if (kfUrl && (mode === "both" || mode === "kf")) {
      kfBtn.style.display = "flex";
      kfBtn.href = kfUrl;
      kfBtn.textContent = wx.kf_button_text || "💬 跳转微信在线咨询窗口";
    } else {
      kfBtn.style.display = "none";
    }
    pBlock.style.display = mode === "kf" && kfUrl ? "none" : "block";
    $("wxBackdrop").classList.add("open");
  }

  function buildSingleOrderMsg(r) {
    const sku = fmtSku(r[0]);
    const pName = state.meta.provinces[r[2]]?.name || "";
    const loc = r[3] && r[3] !== pName ? `${pName}·${r[3]}` : pName;
    const fmt = state.meta.formats[r[7]]?.name || "PDF";
    return (
      `您好！我在书目索引中检索到以下地方旧志，想委托人工核查版本卷册与代找线索：\n` +
      `📖 【${sku}】《${r[1]}》\n` +
      `📍 地区：${loc} ｜ 著录：${fmt}（${r[8]}册/件，${r[9]}）`
    );
  }

  function buildBagOrderMsg() {
    const list = Array.from(state.bag.values());
    const lines = list.map((it, i) => `${i + 1}. 【${it.k}】《${it.t}》${it.l ? "（" + it.l + "）" : ""}`);
    return (
      `您好！我在书目索引中登记了以下 ${list.length} 部待查文献，想委托人工协助核查版本卷册与代找线索：\n` +
      lines.join("\n")
    );
  }

  async function init() {
    const [cfgRes, metaRes, rowsRes] = await Promise.all([
      fetch("./site-config.json?t=" + Date.now()),
      fetch("./data/meta.json"),
      fetch("./data/all_compact.json"),
    ]);

    state.cfg = await cfgRes.json();
    state.meta = await metaRes.json();
    state.allRows = await rowsRes.json();

    // 初始化简繁映射字典
    if (Array.isArray(state.meta.trad_map) && state.meta.trad_map.length === 2) {
      const [tStr, sStr] = state.meta.trad_map;
      for (let i = 0; i < tStr.length; i++) {
        state.tradDict.set(tStr[i], sStr[i]);
      }
    }

    // 应用站点配置文案
    if (state.cfg.site_title) {
      document.title = `${state.cfg.site_title} — 全国历代通志·府志·州志·县志·乡土志目录查询与文献代找`;
      $("siteTitle").textContent = state.cfg.site_title;
      $("navBrandText").textContent = state.cfg.site_title;
    }
    if (state.cfg.site_subtitle) $("siteSubtitle").textContent = state.cfg.site_subtitle;
    if (state.cfg.service_notice && $("footerBundleTip")) $("footerBundleTip").textContent = state.cfg.service_notice;

    // 预构建每条记录的高速搜索串（含编号、书名、省份、地区、朝代、体裁、合订子书名）
    const provs = state.meta.provinces;
    const dyns = state.meta.dynasties;
    const types = state.meta.types;
    const rowMap = new Map();

    for (const r of state.allRows) {
      const sku = fmtSku(r[0]);
      const pName = provs[r[2]]?.name || "";
      const dName = dyns[r[5]]?.name || "";
      const tName = types[r[6]]?.name || "";
      r._normHay = normSearchText(`${sku} ${r[0]} ${r[1]} ${pName} ${r[3]} ${r[4]} ${dName} ${tName} ${r[11]} ${r[13] || ""}`);
      rowMap.set(r[0], r);
    }

    const displayProvs = [...provs]
      .filter((p) => p.count > 0)
      .sort((a, b) => (Boolean(b.slug) - Boolean(a.slug)) || (b.count - a.count));

    // 填充下拉框（按部数降序展示，不改变 meta.provinces 原始索引）
    $("selProv").innerHTML =
      `<option value="">全国省份 (${state.meta.total_works})</option>` +
      displayProvs.map((p) => `<option value="${esc(p.name)}">${esc(p.name)} (${p.count})</option>`).join("");

    $("selDynasty").innerHTML =
      `<option value="">全部朝代</option>` +
      dyns.map((d) => `<option value="${esc(d.name)}">${esc(d.name)} (${d.count})</option>`).join("");

    $("selType").innerHTML =
      `<option value="">全部体裁</option>` +
      types.map((t) => `<option value="${esc(t.name)}">${esc(t.name)} (${t.count})</option>`).join("");

    // 填充底部 32 省静态专页直达链接与首页 6 篇专栏文章
    $("footerProvLinks").innerHTML = displayProvs
      .filter((p) => p.slug)
      .map(
        (p) =>
          `<a class="pill-btn" href="${esc(p.slug)}"><span>${esc(p.name)}方志</span><small>${p.count}部</small></a>`
      )
      .join("");

    $("homeArticlesGrid").innerHTML = (state.meta.articles || [])
      .map(
        (a) => `<a class="topic-card" href="./articles/${esc(a.slug)}">
          <span class="topic-tag">${esc(a.tag)}</span>
          <h3>${esc(a.title)}</h3>
          <p>${esc(a.summary)}</p>
        </a>`
      )
      .join("");

    loadBagFromStorage();
    renderBagBar();

    // 读取 URL 初始参数，若无 URL 参数则自动恢复上次保存的筛选与页码
    const sp = new URLSearchParams(window.location.search);
    const hasUrlFilter = ["prov", "city", "region", "era", "type", "q", "sort", "page"].some((k) => sp.has(k));

    if (hasUrlFilter) {
      state.prov = sp.get("prov") || "";
      state.city = sp.get("city") || "";
      state.region = sp.get("region") || "";
      state.dynasty = sp.get("era") || "";
      state.fzType = sp.get("type") || "";
      state.q = sp.get("q") || "";
      state.sort = sp.get("sort") || "default";
      state.page = Math.max(1, parseInt(sp.get("page"), 10) || 1);
    } else {
      try {
        const savedRaw = localStorage.getItem(STORAGE_FILTER_KEY);
        if (savedRaw) {
          const sv = JSON.parse(savedRaw);
          if (sv && typeof sv === "object") {
            state.prov = sv.prov || "";
            state.city = sv.city || "";
            state.region = sv.region || "";
            state.dynasty = sv.dynasty || "";
            state.fzType = sv.fzType || "";
            state.q = sv.q || "";
            state.sort = sv.sort || "default";
            state.page = Math.max(1, parseInt(sv.page, 10) || 1);
          }
        }
      } catch {}
    }

    $("kwInput").value = state.q;
    $("selProv").value = state.prov;
    $("selDynasty").value = state.dynasty;
    $("selType").value = state.fzType;
    if ($("sortSelect")) $("sortSelect").value = state.sort;

    applyFilters(false);

    // 绑定交互事件
    $("searchBtn").onclick = () => {
      state.q = $("kwInput").value.trim();
      applyFilters(true);
    };
    $("kwInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        state.q = $("kwInput").value.trim();
        applyFilters(true);
      }
    });
    $("selCity").onchange = (e) => {
      state.city = e.target.value;
      state.region = "";
      applyFilters(true);
    };
    $("selProv").onchange = (e) => {
      state.prov = e.target.value;
      state.city = "";
      state.region = "";
      applyFilters(true);
    };
    $("selDynasty").onchange = (e) => {
      state.dynasty = e.target.value;
      applyFilters(true);
    };
    $("selType").onchange = (e) => {
      state.fzType = e.target.value;
      applyFilters(true);
    };
    $("sortSelect").onchange = (e) => {
      state.sort = e.target.value;
      applyFilters(true);
    };

    const resetAll = () => {
      state.q = "";
      state.prov = "";
      state.city = "";
      state.region = "";
      state.dynasty = "";
      state.fzType = "";
      state.sort = "default";
      $("kwInput").value = "";
      $("selProv").value = "";
      if ($("selCity")) $("selCity").value = "";
      $("selDynasty").value = "";
      $("selType").value = "";
      if ($("sortSelect")) $("sortSelect").value = "default";
      try {
        localStorage.removeItem(STORAGE_FILTER_KEY);
      } catch {}
      applyFilters(true);
    };
    $("resetBtn").onclick = resetAll;
    $("clearAllFilterBtn").onclick = resetAll;

    document.querySelector(".hot-queries").addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (!a) return;
      resetAll();
      if (a.dataset.hotQ) {
        state.q = a.dataset.hotQ;
        $("kwInput").value = state.q;
      } else if (a.dataset.hotEra) {
        state.dynasty = a.dataset.hotEra;
        $("selDynasty").value = state.dynasty;
      }
      applyFilters(true);
    });

    $("provPills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-prov]");
      if (!btn) return;
      const p = btn.dataset.prov;
      state.prov = state.prov === p ? "" : p;
      state.city = "";
      state.region = "";
      $("selProv").value = state.prov;
      applyFilters(true);
    });

    $("regionPills").addEventListener("click", (e) => {
      const cbtn = e.target.closest("[data-city]");
      if (cbtn) {
        state.city = cbtn.dataset.city;
        state.region = "";
        applyFilters(true);
        return;
      }
      const btn = e.target.closest("[data-region]");
      if (!btn) return;
      state.region = btn.dataset.region;
      applyFilters(true);
    });

    $("prevBtn").onclick = () => {
      if (state.page > 1) {
        state.page -= 1;
        renderBooks();
        syncUrlParams();
        window.scrollTo({ top: $("bookGrid").offsetTop - 90, behavior: "smooth" });
      }
    };
    $("nextBtn").onclick = () => {
      state.page += 1;
      renderBooks();
      syncUrlParams();
      window.scrollTo({ top: $("bookGrid").offsetTop - 90, behavior: "smooth" });
    };

    $("shareLinkBtn").onclick = async () => {
      await copyStr(window.location.href);
      const btn = $("shareLinkBtn");
      const old = btn.textContent;
      btn.textContent = "✅ 已复制专属链接！";
      setTimeout(() => (btn.textContent = old), 2000);
    };

    document.body.addEventListener("click", (e) => {
      const buyBtn = e.target.closest("[data-buy-sku]");
      if (buyBtn) {
        const r = rowMap.get(Number(buyBtn.dataset.buySku));
        if (r) openWechatModal(buildSingleOrderMsg(r));
        return;
      }
      const bagBtn = e.target.closest("[data-bag-sku]");
      if (bagBtn) {
        // Read-Before-Write：写前重读最新存储，防止移动端 bfcache 后退或跨标签旧内存冲单
        loadBagFromStorage();
        const skuNum = Number(bagBtn.dataset.bagSku);
        const r = rowMap.get(skuNum);
        if (!r) return;
        const sku = fmtSku(r[0]);
        if (state.bag.has(sku)) state.bag.delete(sku);
        else {
          const pName = provs[r[2]]?.name || "";
          const loc = r[3] && r[3] !== pName ? `${pName}·${r[3]}` : pName;
          state.bag.set(sku, { k: sku, t: r[1], l: loc });
        }
        saveBagToStorage();
        renderBooks();
        renderBagBar();
        return;
      }
      const provBundle = e.target.closest("[data-prov-bundle]");
      if (provBundle) {
        const pv = provBundle.dataset.provBundle;
        const regStr = state.city ? `·${state.city}${state.region ? state.region.replace(/^.*(?=·)/, "") : ""}` : "";
        openWechatModal(`您好！我想委托人工核查代找【${pv}${regStr}】历代地方旧志文献线索。`);
        return;
      }
      if (e.target.id === "emptyAskWxBtn") {
        openWechatModal(
          `您好！我想查找关于「${state.prov || ""}${state.q ? " " + state.q : ""}」的古旧县志/府志目录线索，请协助核查。`
        );
      }
    });

    $("bundleAskBtn").onclick = () => {
      const target = state.prov ? `【${state.prov}${state.city ? "·" + state.city : ""}】` : "同县历代旧志";
      openWechatModal(`您好！我想委托人工核查代找${target}相关古籍方志文献线索。`);
    };
    $("fabWechatBtn").onclick = () => {
      if (state.bag.size > 0) openWechatModal(buildBagOrderMsg());
      else openWechatModal("您好！我想咨询地方旧志目录检索与人工代找线索服务。");
    };
    $("clearBagBtn").onclick = () => {
      state.bag.clear();
      saveBagToStorage();
      renderBooks();
      renderBagBar();
    };
    $("checkoutBagBtn").onclick = () => {
      loadBagFromStorage();
      renderBagBar();
      if (state.bag.size > 0) openWechatModal(buildBagOrderMsg());
    };

    const refreshBagState = () => {
      loadBagFromStorage();
      renderBagBar();
      if (state.meta) renderBooks();
    };
    window.addEventListener("pageshow", () => refreshBagState());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refreshBagState();
    });
    window.addEventListener("storage", (ev) => {
      if (!ev.key || ev.key === SHARED_LS_KEY) refreshBagState();
    });

    $("closeWxModalBtn").onclick = () => $("wxBackdrop").classList.remove("open");
    $("wxBackdrop").onclick = (e) => {
      if (e.target.id === "wxBackdrop") $("wxBackdrop").classList.remove("open");
    };
    $("copyWxIdOnlyBtn").onclick = async () => {
      const wid = state.cfg?.wechat?.wechat_id || "";
      await copyStr(wid);
      $("wxCopiedBanner").textContent = `✅ 已复制微信号「${wid}」！请打开微信添加好友粘贴。`;
    };
    $("openWeixinAppBtn").onclick = async () => {
      const wid = state.cfg?.wechat?.wechat_id || "";
      await copyStr(wid);
      $("wxCopiedBanner").textContent = `✅ 已复制微信号「${wid}」，正在唤起打开微信 App…`;
      window.location.href = "weixin://";
    };
    $("copyInquiryAgainBtn").onclick = async () => {
      await copyStr(state.lastOrderText);
      $("wxCopiedBanner").textContent = "✅ 已重新复制方志编号与书名！直接去微信粘贴发送即可。";
    };
  }

  init();
})();
