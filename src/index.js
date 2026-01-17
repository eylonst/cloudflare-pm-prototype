/**
 * REQUIRED BINDINGS:
 *  - D1 binding named: db
 *  - (Optional) Workers AI binding named: AI
 *
 * Routes:
 *  GET /             → HTML dashboard
 *  GET /api/overview → JSON aggregates for dashboard
 *  GET /__version    → health/version info
 */

/**
 * @typedef {Object} Env
 * @property {D1Database} db
 * @property {{ run: (model: string, input: any) => Promise<any> }} [AI]
 */

const APP_VERSION = "dashboard-v2-bi";
const DEFAULT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";

// IMPORTANT: no ${} or nested backticks inside this HTML template.
const DASHBOARD_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Cloudflare Feedback BI Dashboard</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    :root { --border:#e5e7eb; --muted:#6b7280; --bg:#ffffff; --ink:#111827; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif; margin: 24px; color: var(--ink); background: var(--bg); }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .muted { color: var(--muted); font-size: 12px; }
    .row { display:flex; gap:12px; flex-wrap:wrap; margin: 14px 0; align-items:flex-end; }
    label { display:flex; flex-direction:column; gap:6px; font-size:12px; }
    input, select, button { padding: 8px 10px; font-size: 14px; border: 1px solid var(--border); border-radius: 10px; }
    button { cursor:pointer; background:#111827; color:white; border:1px solid #111827; }
    button:disabled { opacity: .55; cursor:not-allowed; }
    .cards { display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin: 10px 0 4px; }
    .card { border: 1px solid var(--border); border-radius: 14px; padding: 12px; background:white; }
    .big { font-size: 28px; font-weight: 650; margin-top: 6px; }
    .grid2 { display:grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
    @media (max-width: 980px) { .grid2 { grid-template-columns: 1fr; } }
    .chart { border: 1px solid var(--border); border-radius: 14px; padding: 12px; background: white; }
    .chart h3 { margin: 0 0 8px; font-size: 14px; }
    .barrow { display:flex; align-items:center; gap:10px; margin: 6px 0; }
    .barlabel { width: 170px; font-size: 12px; color: #374151; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
    .barwrap { flex: 1; height: 10px; border-radius: 999px; background: #f3f4f6; overflow:hidden; }
    .barfill { height: 100%; background: #111827; width: 0%; }
    .barcount { width: 64px; text-align:right; font-variant-numeric: tabular-nums; font-size: 12px; color:#374151; }
    .status { margin-top: 8px; font-size: 12px; }
    .error { color:#b91c1c; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; }
    th, td { border-bottom: 1px solid #f0f2f5; padding: 10px; vertical-align: top; }
    th { text-align:left; font-size: 12px; color: #374151; }
    td { font-size: 13px; }
    tr:hover { background:#f9fafb; cursor:pointer; }
    .small { font-size: 12px; color:#374151; }
  </style>
</head>
<body>
  <h1>Cloudflare Feedback BI Dashboard</h1>
  <div class="muted">PM assignment: mock user feedback in D1, surfaced via Workers.</div>

  <!-- FILTERS -->
  <div class="row" style="margin-top:16px;">
    <label>
      Source
      <select id="source">
        <option value="">All</option>
        <option value="Email">Email</option>
        <option value="Support Ticket">Support Ticket</option>
        <option value="Discord">Discord</option>
        <option value="GitHub Issue">GitHub Issue</option>
        <option value="Reddit">Reddit</option>
        <option value="Community Forum">Community Forum</option>
        <option value="X/Twitter">X/Twitter</option>
      </select>
    </label>

    <label>
      Theme
      <select id="theme">
        <option value="">All</option>
        <option value="User Experience">User Experience</option>
        <option value="Security">Security</option>
        <option value="Security Controls">Security Controls</option>
        <option value="Rate Limits">Rate Limits</option>
        <option value="Latency and Performance">Latency and Performance</option>
        <option value="Debugging and Observability">Debugging and Observability</option>
        <option value="AI & ML">AI & ML</option>
        <option value="Reporting">Reporting</option>
        <option value="Migrations">Migrations</option>
      </select>
    </label>

    <label>
      Sentiment
      <select id="sentiment">
        <option value="">All</option>
        <option value="negative">Negative</option>
        <option value="neutral">Neutral</option>
        <option value="positive">Positive</option>
      </select>
    </label>

    <label>
      Urgency
      <select id="urgency">
        <option value="">All</option>
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
        <option value="critical">Critical</option>
      </select>
    </label>

    <label>
      Start date
      <input type="date" id="start_date" />
    </label>
    <label>
      End date
      <input type="date" id="end_date" />
    </label>
    <label>
      Limit (sample rows)
      <input type="number" id="limit" value="10" min="1" max="100" />
    </label>
    <button id="run">Run</button>
  </div>

  <div id="status" class="status"></div>

  <!-- SUMMARY CARDS -->
  <div class="cards" id="cards"></div>

  <!-- CHARTS -->
  <div class="grid2" style="margin-top:12px;">
    <div class="chart">
      <h3>By sentiment</h3>
      <div id="sentiment-bars"></div>
    </div>
    <div class="chart">
      <h3>By source</h3>
      <div id="source-bars"></div>
    </div>
  </div>

  <div class="chart" style="margin-top:12px;">
    <h3>By theme</h3>
    <div id="theme-bars"></div>
  </div>

  <!-- SAMPLE TABLE -->
  <div class="chart" style="margin-top:12px;">
    <h3>Sample feedback (latest)</h3>
    <table>
      <thead>
        <tr>
          <th>Created</th>
          <th>Source</th>
          <th>Product</th>
          <th>Theme</th>
          <th>Sentiment</th>
          <th>Urgency</th>
          <th>Title</th>
          <th>Body</th> <!-- NEW BODY COLUMN -->
        </tr>
      </thead>
      <tbody id="sample-rows"></tbody>
    </table>
  </div>

  <!-- BODY VIEWER -->
  <div class="chart" style="margin-top:12px;">
    <h3>Selected feedback</h3>
    <div id="selected-feedback" class="small">
      Click a row in the table above to see the full feedback body.
    </div>
  </div>

  <script>
    function renderCards(data) {
      var cards = document.getElementById("cards");
      cards.innerHTML = "";

      function addCard(label, value) {
        var card = document.createElement("div");
        card.className = "card";
        card.innerHTML =
          '<div class="small">' + label + "</div>" +
          '<div class="big">' + value + "</div>";
        cards.appendChild(card);
      }

      addCard("Total feedback", data.total_count);
      addCard("Distinct sentiments", data.by_sentiment.length);
      addCard("Distinct sources", data.by_source.length);
      addCard("Distinct themes", data.by_theme.length);
    }

    function renderBars(containerId, rows) {
      var container = document.getElementById(containerId);
      container.innerHTML = "";

      if (!rows || rows.length === 0) {
        container.textContent = "No data";
        return;
      }

      var max = 1;
      for (var i = 0; i < rows.length; i++) {
        if ((rows[i].count || 0) > max) max = rows[i].count;
      }

      rows.forEach(function(row) {
        var label = row.label || row.sentiment || row.source || row.theme || "unknown";
        var pct = Math.round((row.count / max) * 100);

        var wrap = document.createElement("div");
        wrap.className = "barrow";

        var lbl = document.createElement("div");
        lbl.className = "barlabel";
        lbl.title = label;
        lbl.textContent = label;

        var barWrap = document.createElement("div");
        barWrap.className = "barwrap";

        var barFill = document.createElement("div");
        barFill.className = "barfill";
        barFill.style.width = pct + "%";

        var count = document.createElement("div");
        count.className = "barcount";
        count.textContent = row.count;

        barWrap.appendChild(barFill);
        wrap.appendChild(lbl);
        wrap.appendChild(barWrap);
        wrap.appendChild(count);

        container.appendChild(wrap);
      });
    }

    function showDetail(row) {
      var el = document.getElementById("selected-feedback");
      if (!row) {
        el.textContent = "Click a row in the table above to see the full feedback body.";
        return;
      }

      var created = (row.created_at || "").slice(0, 16);
      var metaLine = [];
      if (created) metaLine.push(created);
      if (row.source) metaLine.push(row.source);
      if (row.product) metaLine.push(row.product);
      if (row.sentiment) metaLine.push("sentiment: " + row.sentiment);
      if (row.urgency) metaLine.push("urgency: " + row.urgency);

      el.innerHTML =
        "<div><strong>" + (row.title || "") + "</strong></div>" +
        "<div class='small' style='margin-top:4px;'>" +
          metaLine.join(" · ") +
        "</div>" +
        "<div style='margin-top:8px; white-space:pre-wrap;'>" +
          (row.body || "") +
        "</div>";
    }

    function renderSample(rows) {
      var tbody = document.getElementById("sample-rows");
      tbody.innerHTML = "";

      rows.forEach(function(r) {
        var tr = document.createElement("tr");

        function td(text, small) {
          var cell = document.createElement("td");
          if (small) cell.className = "small";
          cell.textContent = text || "";
          tr.appendChild(cell);
        }

        td((r.created_at || "").slice(0, 16), true);
        td(r.source, true);
        td(r.product, true);
        td(r.theme, true);
        td(r.sentiment, true);
        td(r.urgency, true);
        td(r.title, false);

        // Body preview column (truncate so the table stays readable)
        var bodyText = r.body || "";
        if (bodyText.length > 140) {
          bodyText = bodyText.slice(0, 137) + "...";
        }
        td(bodyText, true);

        // Clicking a row shows full details in the panel below
        tr.onclick = function() {
          showDetail(r);
        };

        tbody.appendChild(tr);
      });

      if (rows.length > 0) {
        showDetail(rows[0]);
      } else {
        showDetail(null);
      }
    }

    async function loadDashboard() {
      var statusEl = document.getElementById("status");
      statusEl.textContent = "Loading data from D1...";
      statusEl.classList.remove("error");

      var params = new URLSearchParams();
      var src = document.getElementById("source").value;
      var theme = document.getElementById("theme").value;
      var sentiment = document.getElementById("sentiment").value;
      var urgency = document.getElementById("urgency").value;
      var start = document.getElementById("start_date").value;
      var end = document.getElementById("end_date").value;
      var limit = document.getElementById("limit").value || "10";

      if (src) params.set("source", src);
      if (theme) params.set("theme", theme);
      if (sentiment) params.set("sentiment", sentiment);
      if (urgency) params.set("urgency", urgency);
      if (start) params.set("start", start);
      if (end) params.set("end", end);
      params.set("limit", limit);

      try {
        var res = await fetch("/api/overview?" + params.toString());
        var data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || "Request failed");
        }

        statusEl.textContent = "Loaded " + data.total_count + " feedback rows (filtered)";
        renderCards(data);
        renderBars("sentiment-bars", data.by_sentiment);
        renderBars("source-bars", data.by_source);
        renderBars("theme-bars", data.by_theme);
        renderSample(data.sample_rows || []);
      } catch (err) {
        console.error(err);
        statusEl.textContent = "Error loading data: " + err.message;
        statusEl.classList.add("error");
      }
    }

    document.getElementById("run").addEventListener("click", loadDashboard);
    window.addEventListener("load", loadDashboard);
  </script>
</body>
</html>`;

// Build WHERE + params from filters
function buildFilters(url) {
  const where = [];
  const params = [];

  const source = url.searchParams.get("source") || "";
  const theme = url.searchParams.get("theme") || "";
  const sentiment = url.searchParams.get("sentiment") || "";
  const urgency = url.searchParams.get("urgency") || "";
  const start = url.searchParams.get("start") || "";
  const end = url.searchParams.get("end") || "";

  if (source) {
    where.push("source = ?");
    params.push(source);
  }
  if (theme) {
    where.push("theme = ?");
    params.push(theme);
  }
  if (sentiment) {
    where.push("sentiment = ?");
    params.push(sentiment);
  }
  if (urgency) {
    where.push("urgency = ?");
    params.push(urgency);
  }
  if (start) {
    where.push("substr(created_at, 1, 10) >= ?");
    params.push(start);
  }
  if (end) {
    where.push("substr(created_at, 1, 10) <= ?");
    params.push(end);
  }

  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  return { whereSql, params };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    // 1) HTML dashboard
    if (path === "/") {
      return new Response(DASHBOARD_HTML, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    // 2) Aggregated JSON API
    if (path === "/api/overview") {
      try {
        const { whereSql, params } = buildFilters(url);

        // Total count
        const totalRow = await env.db
          .prepare("SELECT COUNT(*) AS count FROM feedback " + whereSql)
          .bind(...params)
          .first();
        const total_count = totalRow ? totalRow.count : 0;

        // By sentiment
        const bySentiment = await env.db
          .prepare(
            "SELECT sentiment AS label, COUNT(*) AS count " +
            "FROM feedback " +
            whereSql +
            " GROUP BY sentiment " +
            "ORDER BY count DESC"
          )
          .bind(...params)
          .all();

        // By source
        const bySource = await env.db
          .prepare(
            "SELECT source AS label, COUNT(*) AS count " +
            "FROM feedback " +
            whereSql +
            " GROUP BY source " +
            "ORDER BY count DESC"
          )
          .bind(...params)
          .all();

        // By theme
        const byTheme = await env.db
          .prepare(
            "SELECT theme AS label, COUNT(*) AS count " +
            "FROM feedback " +
            whereSql +
            " GROUP BY theme " +
            "ORDER BY count DESC"
          )
          .bind(...params)
          .all();

        // Sample rows (latest N) – include body so we can show it
        const limit = Math.max(
          1,
          Math.min(parseInt(url.searchParams.get("limit") || "10", 10), 100)
        );

        const sample = await env.db
          .prepare(
            "SELECT feedback_id, created_at, source, product, theme, " +
              "sentiment, urgency, title, body " +
            "FROM feedback " +
            whereSql +
            " ORDER BY created_at DESC " +
            "LIMIT " + limit
          )
          .bind(...params)
          .all();

        const payload = {
          app_version: APP_VERSION,
          total_count,
          by_sentiment: bySentiment.results || [],
          by_source: bySource.results || [],
          by_theme: byTheme.results || [],
          sample_rows: sample.results || [],
        };

        return new Response(JSON.stringify(payload), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({ error: (err && err.message) || String(err) }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
    }

    // 3) Tiny health/version check
    if (path === "/__version") {
      return new Response(
        JSON.stringify({ app_version: APP_VERSION, model: DEFAULT_MODEL }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response("Not found", { status: 404 });
  },
};
