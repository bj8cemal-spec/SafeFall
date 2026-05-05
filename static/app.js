/**
 * app.js — NutriScan AI Calorie Tracker v2
 * Fixed image upload, auto add meal after scan, dashboard refresh.
 */

"use strict";

/* ─── STATE ────────────────────────────────────────────────────────────────── */
const State = {
  user: null,
  today: null,
  history: null,
  foods: [],
  selectedFood: null,
  detectedFood: null,
  currentFoodNutrition: null,
  currentPage: "home",
};

/* ─── FLOAT PRECISION HELPER ───────────────────────────────────────────────── */
const f1 = (v) => Number((parseFloat(v) || 0).toFixed(1));
const f1g = (v) => `${f1(v)}g`;

/* ─── API HELPER ────────────────────────────────────────────────────────────── */
const API = {
  async call(url, opts = {}) {
    const isFormData = opts.body instanceof FormData;

    const res = await fetch(url, {
      credentials: "include",
      headers: isFormData
        ? { ...(opts.headers || {}) }
        : { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });

    const text = await res.text();

    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Server returned invalid JSON (${res.status})`);
    }

    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  },

  get: (url) => API.call(url, { method: "GET" }),
  post: (url, body) =>
    API.call(url, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  put: (url, body) =>
    API.call(url, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  del: (url) => API.call(url, { method: "DELETE" }),
  postForm: (url, formData) =>
    API.call(url, {
      method: "POST",
      body: formData,
    }),
};

/* ─── UI UTILITIES ─────────────────────────────────────────────────────────── */
const UI = {
  show(id) {
    document.getElementById(id)?.classList.remove("hidden");
  },
  hide(id) {
    document.getElementById(id)?.classList.add("hidden");
  },
  text(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  },
  val(id) {
    return document.getElementById(id)?.value || "";
  },
  setVal(id, v) {
    const el = document.getElementById(id);
    if (el) el.value = v;
  },

  showScreen(name) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById(`screen-${name}`)?.classList.add("active");
  },

  showPage(name) {
    document.querySelectorAll(".page").forEach((p) => p.classList.add("hidden"));
    document.getElementById(`page-${name}`)?.classList.remove("hidden");
    State.currentPage = name;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(`[data-page="${name}"]`).forEach((b) => b.classList.add("active"));
  },

  toast(msg, ms = 2500) {
    const t = document.getElementById("toast");
    if (!t) {
      alert(msg);
      return;
    }
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.add("hidden"), ms);
  },

  spinner(show) {
    document.getElementById("spinner")?.classList.toggle("hidden", !show);
  },

  showError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg;
  },
  clearError(id) {
    const el = document.getElementById(id);
    if (el) el.textContent = "";
  },
};

/* ─── GREETING ─────────────────────────────────────────────────────────────── */
function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning ☀️";
  if (h < 17) return "Good afternoon 🌤️";
  return "Good evening 🌙";
}

/* ─── AUTH ─────────────────────────────────────────────────────────────────── */
const Auth = {
  init() {
    document.querySelectorAll(".auth-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        UI.hide("form-login");
        UI.hide("form-register");
        UI.show(`form-${tab.dataset.tab}`);
      });
    });

    document.getElementById("btn-login")?.addEventListener("click", Auth.login);
    document.getElementById("btn-register")?.addEventListener("click", Auth.register);

    ["login-email", "login-password", "reg-email", "reg-password"].forEach((id) => {
      document.getElementById(id)?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") id.startsWith("reg-") ? Auth.register() : Auth.login();
      });
    });
  },

  async login() {
    const email = UI.val("login-email").trim().toLowerCase();
    const password = UI.val("login-password");
    UI.clearError("login-error");

    if (!email || !password) {
      UI.showError("login-error", "Please fill in all fields");
      return;
    }

    UI.spinner(true);
    try {
      const d = await API.post("/api/login", { email, password });
      State.user = d.user;
      Auth._after(d.redirect);
    } catch (e) {
      UI.showError("login-error", e.message);
    } finally {
      UI.spinner(false);
    }
  },

  async register() {
    const email = UI.val("reg-email").trim().toLowerCase();
    const password = UI.val("reg-password");
    UI.clearError("reg-error");

    if (!email || !password) {
      UI.showError("reg-error", "Please fill in all fields");
      return;
    }

    if (password.length < 6) {
      UI.showError("reg-error", "Password must be at least 6 characters");
      return;
    }

    UI.spinner(true);
    try {
      const d = await API.post("/api/register", { email, password });
      State.user = d.user;
      Auth._after(d.redirect);
    } catch (e) {
      UI.showError("reg-error", e.message);
    } finally {
      UI.spinner(false);
    }
  },

  async logout() {
    await API.post("/api/logout", {});
    State.user = null;
    State.today = null;
    UI.showScreen("auth");
  },

  _after(redirect) {
    if (redirect === "/onboarding") {
      UI.showScreen("onboarding");
      Onboarding.init();
    } else {
      App.enterMain();
    }
  },
};

/* ─── ONBOARDING ───────────────────────────────────────────────────────────── */
const Onboarding = {
  data: { gender: null, activity_level: null, goal: null },

  init() {
    Onboarding._pills("ob-gender", (v) => (Onboarding.data.gender = v));

    document.querySelectorAll("#ob-activity .activity-card").forEach((c) => {
      c.addEventListener("click", () => {
        document.querySelectorAll("#ob-activity .activity-card").forEach((x) =>
          x.classList.remove("active")
        );
        c.classList.add("active");
        Onboarding.data.activity_level = c.dataset.value;
      });
    });

    document.querySelectorAll("#ob-goal .goal-card").forEach((c) => {
      c.addEventListener("click", () => {
        document.querySelectorAll("#ob-goal .goal-card").forEach((x) =>
          x.classList.remove("active")
        );
        c.classList.add("active");
        Onboarding.data.goal = c.dataset.value;
      });
    });

    document.getElementById("btn-ob-save")?.addEventListener("click", Onboarding.save);
  },

  _pills(id, cb) {
    document.querySelectorAll(`#${id} .pill`).forEach((p) => {
      p.addEventListener("click", () => {
        document.querySelectorAll(`#${id} .pill`).forEach((x) => x.classList.remove("active"));
        p.classList.add("active");
        cb(p.dataset.value);
      });
    });
  },

  next(step) {
    if (step === 1 && (!UI.val("ob-name") || !UI.val("ob-age") || !Onboarding.data.gender)) {
      UI.toast("Please fill in name, age, and gender");
      return;
    }

    if (
      step === 2 &&
      (!UI.val("ob-weight") || !UI.val("ob-height") || !Onboarding.data.activity_level)
    ) {
      UI.toast("Please fill in weight, height, and activity level");
      return;
    }

    document.getElementById(`ob-step-${step}`)?.classList.remove("active");
    document.getElementById(`ob-step-${step + 1}`)?.classList.add("active");
    document.querySelectorAll(".dot").forEach((d, i) => d.classList.toggle("active", i <= step));
  },

  async save() {
    UI.clearError("ob-error");

    const p = {
      name: UI.val("ob-name"),
      age: parseInt(UI.val("ob-age")),
      gender: Onboarding.data.gender,
      weight: parseFloat(UI.val("ob-weight")),
      height: parseFloat(UI.val("ob-height")),
      activity_level: Onboarding.data.activity_level,
      goal: Onboarding.data.goal,
    };

    if (!p.goal) {
      UI.showError("ob-error", "Please select a goal");
      return;
    }

    if (Object.values(p).some((v) => v === null || v === undefined || v === "" || Number.isNaN(v))) {
      UI.showError("ob-error", "Please complete all fields");
      return;
    }

    UI.spinner(true);
    try {
      const d = await API.put("/api/profile", p);
      State.user = d.user;
      App.enterMain();
    } catch (e) {
      UI.showError("ob-error", e.message);
    } finally {
      UI.spinner(false);
    }
  },
};

/* ─── MAIN APP ─────────────────────────────────────────────────────────────── */
const App = {
  async enterMain() {
    UI.showScreen("main");
    App._setupNav();
    App._setupDarkMode();
    App._setupLogout();
    await App.loadFoods();
    await App.refreshToday();
    UI.text("greeting-text", getGreeting());
    UI.showPage("home");
  },

  _setupNav() {
    document.querySelectorAll("[data-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const page = btn.dataset.page;
        UI.showPage(page);
        if (page === "home") App.refreshToday();
        if (page === "history") App.loadHistory();
        if (page === "profile") Profile.render();
        if (page === "add") AddMeal.reset();
      });
    });
  },

  _setupDarkMode() {
    const btn = document.getElementById("btn-dark-toggle");
    btn?.addEventListener("click", async () => {
      const dark = document.body.classList.toggle("dark-mode");
      document.getElementById("icon-sun")?.classList.toggle("hidden", dark);
      document.getElementById("icon-moon")?.classList.toggle("hidden", !dark);
      try {
        await API.put("/api/profile", { dark_mode: dark });
        if (State.user) State.user.dark_mode = dark;
      } catch (_) {}
    });

    if (State.user?.dark_mode) {
      document.body.classList.add("dark-mode");
      document.getElementById("icon-sun")?.classList.add("hidden");
      document.getElementById("icon-moon")?.classList.remove("hidden");
    }
  },

  _setupLogout() {
    document.getElementById("btn-logout")?.addEventListener("click", () => Auth.logout());
  },

  async loadFoods() {
    try {
      const d = await API.get("/api/foods");
      State.foods = d.foods;
      AddMeal.renderFoodGrid();
    } catch (e) {
      console.error("loadFoods", e);
    }
  },

  async refreshToday() {
    try {
      const d = await API.get("/api/today");
      State.today = d;
      Dashboard.render(d);
    } catch (e) {
      console.error("refreshToday", e);
    }
  },

  async loadHistory() {
    try {
      const d = await API.get("/api/history?days=14");
      State.history = d;
      History.render(d);
    } catch (e) {
      console.error("loadHistory", e);
    }
  },
};

window.App = App;
window.App.onboardNext = (step) => Onboarding.next(step);

/* ─── WATER TRACKER ─────────────────────────────────────────────────────────── */
const Water = {
  _goal: 8,

  async load() {
    try {
      const d = await API.get("/api/water");
      Water._goal = d.goal || 8;
      Water.render(d.glasses, d.goal);
    } catch (e) {
      console.error("loadWater", e);
    }
  },

  async add() {
    const current = parseInt(document.getElementById("nav-water-count")?.textContent) || 0;
    Water.render(Math.min(current + 1, 20), Water._goal);

    try {
      const d = await API.post("/api/water", {});
      Water._goal = d.goal || 8;
      Water.render(d.glasses, d.goal);
    } catch (e) {
      UI.toast("Water update failed");
      Water.load();
    }
  },

  render(glasses, goal = 8) {
    Water._goal = goal;

    const badge = document.getElementById("nav-water-count");
    if (badge) badge.textContent = `${glasses}/${goal}`;

    const navBtn = document.getElementById("nav-water-btn");
    if (navBtn) navBtn.classList.toggle("water-full", glasses >= goal);

    const countEl = document.getElementById("water-count");
    if (countEl) countEl.textContent = glasses;

    const goalEl = document.getElementById("water-goal-num");
    if (goalEl) goalEl.textContent = goal;

    const rowIcons = document.getElementById("water-icons");
    if (rowIcons) {
      rowIcons.innerHTML = Array.from({ length: goal }, (_, i) =>
        `<span class="water-glass${i < glasses ? " filled" : ""}" title="Glass ${i + 1}">💧</span>`
      ).join("");
    }

    renderWaterGlasses(glasses);

    const msg = document.getElementById("water-msg");
    if (msg) {
      if (glasses >= goal) {
        msg.textContent = "🎉 Daily goal reached!";
        msg.style.color = "var(--green)";
      } else {
        msg.textContent = `${goal - glasses} more to reach your goal`;
        msg.style.color = "var(--text-3)";
      }
    }
  },
};

/* ─── DASHBOARD ────────────────────────────────────────────────────────────── */
const Dashboard = {
  render(data) {
    if (!data) return;

    const {
      totals = { calories: 0, protein: 0, carbs: 0, fat: 0 },
      goal = 2000,
      remaining = 2000,
      progress_pct = 0,
      meals = [],
      protein_goal,
      carbs_goal,
      fat_goal,
      water_glasses,
      water_goal,
    } = data;

    const circ = 2 * Math.PI * 82;
    const offset = circ - (circ * Math.min(progress_pct, 100)) / 100;
    const fill = document.getElementById("ring-fill");

    if (fill) {
      fill.style.strokeDasharray = circ;
      fill.style.strokeDashoffset = offset;
      fill.style.stroke = progress_pct >= 100 ? "#FF7A3D" : "var(--green)";
    }

    Dashboard._animateNum("ring-cal", f1(totals.calories));
    UI.text("stat-goal", goal);
    UI.text("stat-remain", f1(remaining));

    UI.text("remaining-kcal", f1(remaining));
    const remLabel = document.getElementById("remaining-label");
    if (remLabel) {
      if (f1(remaining) <= 0) {
        remLabel.textContent = "🚫 Over daily goal!";
        remLabel.style.color = "var(--red)";
      } else {
        remLabel.textContent = "🔥 kcal left today";
        remLabel.style.color = "var(--text-2)";
      }
    }

    const pg = f1(protein_goal || 150);
    const cg = f1(carbs_goal || 250);
    const fg = f1(fat_goal || 80);

    Dashboard._setMacro("protein", totals.protein, pg);
    Dashboard._setMacro("carbs", totals.carbs, cg);
    Dashboard._setMacro("fat", totals.fat, fg);

    UI.text("macro-protein-goal", `/ ${pg}g`);
    UI.text("macro-carbs-goal", `/ ${cg}g`);
    UI.text("macro-fat-goal", `/ ${fg}g`);

    Water.render(water_glasses ?? 0, water_goal ?? 8);

    const list = document.getElementById("meals-list");
    UI.text("meal-count", `${meals.length} item${meals.length !== 1 ? "s" : ""}`);

    if (!list) return;

    if (meals.length === 0) {
      list.innerHTML = `
        <div class="meals-empty">
          <div class="empty-icon">🥗</div>
          <p>No meals logged yet</p>
          <span>Tap + to add your first meal</span>
        </div>`;
      return;
    }

    const emojiMap = { pizza: "🍕", burger: "🍔", rice: "🍚", fries: "🍟", salad: "🥗" };

    list.innerHTML = meals
      .map((m) => {
        const key =
          ["pizza", "burger", "rice", "fries", "salad"].find((k) =>
            (m.food_name || "").toLowerCase().includes(k)
          ) || "pizza";
        const emoji = emojiMap[key] || "🍽️";

        return `
        <div class="meal-item" id="meal-${m.id}">
          <div class="meal-emoji">${emoji}</div>
          <div class="meal-info">
            <div class="meal-name">${m.food_name}</div>
            <div class="meal-sub">${f1(m.grams)}g · ${m.meal_type || "snack"} · ${m.logged_at || ""}</div>
          </div>
          <div class="meal-cal">${f1(m.calories)}</div>
          <button class="meal-delete" onclick="Dashboard.deleteMeal(${m.id})" title="Remove">✕</button>
        </div>`;
      })
      .join("");
  },

  _setMacro(type, val, goalVal) {
    const v = f1(val);
    const g = f1(goalVal) || 1;
    const pct = Math.min(100, (v / g) * 100);
    const bar = document.getElementById(`macro-${type}-bar`);
    const txt = document.getElementById(`macro-${type}-val`);
    if (bar) bar.style.width = `${pct}%`;
    if (txt) txt.textContent = f1g(v);
  },

  _animateNum(id, target) {
    const el = document.getElementById(id);
    if (!el) return;

    const start = parseInt(el.textContent) || 0;
    const diff = target - start;
    const t0 = performance.now();

    const step = (now) => {
      const p = Math.min(1, (now - t0) / 800);
      const ease = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(start + diff * ease);
      if (p < 1) requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  },

  async deleteMeal(id) {
    try {
      await API.del(`/api/delete_meal/${id}`);
      const el = document.getElementById(`meal-${id}`);
      if (el) {
        el.style.cssText = "opacity:0;transform:translateX(20px);transition:all .2s";
        setTimeout(() => el.remove(), 200);
      }
      await App.refreshToday();
      UI.toast("Meal removed");
    } catch (e) {
      UI.toast("Failed to remove meal");
    }
  },
};

/* ─── ADD MEAL ─────────────────────────────────────────────────────────────── */
const AddMeal = {
  init() {
    document.getElementById("btn-scan")?.addEventListener("click", AddMeal.scanImage);
    document.getElementById("img-input")?.addEventListener("change", AddMeal._onFileChange);
    document.getElementById("meal-grams")?.addEventListener("input", AddMeal.updatePreview);
    document.getElementById("btn-log-meal")?.addEventListener("click", AddMeal.logMeal);
  },

  reset() {
    State.selectedFood = null;
    State.detectedFood = null;
    State.currentFoodNutrition = null;

    document.getElementById("img-preview")?.classList.add("hidden");
    document.getElementById("scanner-placeholder")?.classList.remove("hidden");

    const imgInput = document.getElementById("img-input");
    if (imgInput) imgInput.value = "";

    UI.hide("detection-result");
    UI.hide("meal-details-card");

    document.querySelectorAll(".food-chip").forEach((c) => c.classList.remove("active"));

    const gramsInput = document.getElementById("meal-grams");
    if (gramsInput) gramsInput.value = "";

    AddMeal.updatePreview();
  },

  renderFoodGrid() {
    const grid = document.getElementById("food-grid");
    if (!grid || !Array.isArray(State.foods)) return;

    grid.innerHTML = State.foods
      .map(
        (f) => `
      <div class="food-chip" data-key="${f.key}" onclick="AddMeal.selectFood('${f.key}')">
        <span class="food-chip-emoji">${f.emoji}</span>
        <span class="food-chip-name">${f.label}</span>
        <span class="food-chip-cal">${f.kcal_per_100g} kcal/100g</span>
      </div>`
      )
      .join("");
  },

  selectFood(key) {
    State.selectedFood = key;
    const food = State.foods.find((f) => f.key === key);
    if (!food) return;

    document.querySelectorAll(".food-chip").forEach((c) => c.classList.remove("active"));
    document.querySelector(`.food-chip[data-key="${key}"]`)?.classList.add("active");

    UI.text("sel-food-emoji", food.emoji);
    UI.text("sel-food-name", food.label);
    UI.show("meal-details-card");
    AddMeal.updatePreview();
  },

  _onFileChange(e) {
    const file = e.target.files[0];
    if (!file) return;

    const r = new FileReader();
    r.onload = (ev) => {
      const prev = document.getElementById("img-preview");
      const ph = document.getElementById("scanner-placeholder");
      if (prev) {
        prev.src = ev.target.result;
        prev.classList.remove("hidden");
      }
      if (ph) ph.classList.add("hidden");
    };
    r.readAsDataURL(file);
  },

  async scanImage() {
    const file = document.getElementById("img-input")?.files[0];

    if (!file) {
      UI.toast("Please select an image first");
      return;
    }

    UI.spinner(true);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const result = await API.postForm("/api/detect_food", formData);

      State.detectedFood = result;
      State.currentFoodNutrition = {
        kcal: result.kcal_per_100g,
        protein: result.protein,
        carbs: result.carbs,
        fat: result.fat,
      };

      const emojiEl = document.getElementById("detected-emoji");
      if (emojiEl) emojiEl.textContent = result.emoji || "🍽️";

      UI.text("detected-name", result.food_name || "Unknown");
      UI.text("detected-conf", `${Math.round((result.confidence || 0) * 100)}% confidence`);
      UI.show("detection-result");

      if (result.food_key) {
        AddMeal.selectFood(result.food_key);
      }

      const gramsInput = document.getElementById("meal-grams");
      if (gramsInput) gramsInput.value = "";

      UI.show("meal-details-card");
      AddMeal.updatePreview();

      UI.toast("Introduce gramajul și apasă Log Meal");
    } catch (e) {
      UI.toast("Scan failed: " + e.message);
      console.error("scanImage", e);
    } finally {
      UI.spinner(false);
    }
  },

  updatePreview() {
    const grams = parseFloat(UI.val("meal-grams")) || 0;
    const n = State.currentFoodNutrition;

    if (!n || grams <= 0) {
      UI.text("prev-cal", "0");
      UI.text("prev-prot", "0g");
      UI.text("prev-carbs", "0g");
      UI.text("prev-fat", "0g");
      return;
    }

    const factor = grams / 100;
    UI.text("prev-cal", Math.round(n.kcal * factor));
    UI.text("prev-prot", f1g(n.protein * factor));
    UI.text("prev-carbs", f1g(n.carbs * factor));
    UI.text("prev-fat", f1g(n.fat * factor));
  },

  async logMeal() {
    if (!State.selectedFood) {
      UI.toast("Please select a food first");
      return;
    }

    const grams = parseFloat(UI.val("meal-grams"));
    const meal_type = UI.val("meal-type") || "snack";

    if (!grams || grams <= 0) {
      UI.toast("Enter a valid gram amount");
      return;
    }

    UI.spinner(true);
    try {
      await API.post("/api/add_meal", {
        food_key: State.selectedFood,
        grams,
        meal_type,
        ai_detected: !!State.detectedFood,
        ai_confidence: State.detectedFood?.confidence || null,
      });

      UI.toast("✓ Meal logged!");
      AddMeal.reset();
      UI.showPage("home");
      await App.refreshToday();
    } catch (e) {
      UI.toast("Error: " + e.message);
    } finally {
      UI.spinner(false);
    }
  },
};

/* ─── HISTORY ───────────────────────────────────────────────────────────────── */
const History = {
  render(data) {
    const history = data?.history || [];
    const goal = data?.goal || 2000;

    const chartEl = document.getElementById("bar-chart");
    if (chartEl) {
      const days14 = history.slice(-14);
      const values = days14.map((d) => d.totals.calories);
      const maxVal = Math.max(...values, goal, 1);

      const W = 280;
      const H = 92;
      const LABEL_H = 18;
      const BAR_GAP = 3;
      const n = days14.length;
      const barW = n > 0 ? Math.floor((W - BAR_GAP * (n - 1)) / n) : 20;
      const goalY = H - Math.round((goal / maxVal) * H);

      const bars = days14
        .map((d, i) => {
          const cal = d.totals.calories;
          const barH = cal > 0 ? Math.max(4, Math.round((cal / maxVal) * H)) : 4;
          const x = i * (barW + BAR_GAP);
          const y = H - barH;
          const color = cal > goal ? "#FF7A3D" : "#2DBE6C";
          const label =
            d.label === "Today" ? "Now" : d.label === "Yesterday" ? "Yest" : d.date.slice(5);
          const opacity = cal === 0 ? 0.18 : 0.9;

          return `
          <rect x="${x}" y="${y}" width="${barW}" height="${barH}"
                fill="${color}" opacity="${opacity}" rx="3" ry="3"
                class="chart-bar"
                data-cal="${Math.round(cal)}" data-date="${d.label}">
            <animate attributeName="height" from="0" to="${barH}" dur="0.55s"
                     begin="${i * 0.04}s" fill="freeze"
                     calcMode="spline" keySplines="0.4 0 0.2 1" keyTimes="0;1"/>
            <animate attributeName="y" from="${H}" to="${y}" dur="0.55s"
                     begin="${i * 0.04}s" fill="freeze"
                     calcMode="spline" keySplines="0.4 0 0.2 1" keyTimes="0;1"/>
          </rect>
          <text x="${x + barW / 2}" y="${H + LABEL_H - 2}"
                text-anchor="middle" class="chart-label">${label}</text>`;
        })
        .join("");

      const goalLine = `<line x1="0" y1="${goalY}" x2="${W}" y2="${goalY}"
        stroke="#2DBE6C" stroke-width="1" stroke-dasharray="4 3" opacity="0.4"/>
        <text x="${W - 2}" y="${goalY - 3}" text-anchor="end" class="chart-goal-label">goal</text>`;

      chartEl.innerHTML = `
        <svg viewBox="0 0 ${W} ${H + LABEL_H}" xmlns="http://www.w3.org/2000/svg"
             class="history-svg" preserveAspectRatio="xMidYMid meet">
          ${goalLine}
          ${bars}
        </svg>`;
    }

    const list = document.getElementById("history-list");
    if (!list) return;

    const days = [...history].reverse().filter((d) => d.totals.meal_count > 0);

    if (!days.length) {
      list.innerHTML = `<div class="history-empty">No meals tracked yet</div>`;
      return;
    }

    const em = { pizza: "🍕", burger: "🍔", rice: "🍚", fries: "🍟", salad: "🥗" };

    list.innerHTML = days
      .map(
        (d) => `
      <div class="history-day">
        <div class="history-day-header">
          <span class="history-day-date">${d.label}
            <span style="font-size:11px;color:var(--text-3);font-weight:500">&nbsp;${d.date}</span>
          </span>
          <span class="history-day-cal">${f1(d.totals.calories)} kcal</span>
        </div>
        <div class="history-day-meals">
          ${d.meals
            .map((m) => {
              const key =
                ["pizza", "burger", "rice", "fries", "salad"].find((k) =>
                  (m.food_name || "").toLowerCase().includes(k)
                ) || "pizza";
              return `
              <div class="history-meal-row">
                <span class="history-meal-name">
                  ${em[key] || "🍽️"} ${m.food_name}
                  <span style="color:var(--text-3)">${f1(m.grams)}g</span>
                </span>
                <span class="history-meal-kcal">${f1(m.calories)} kcal</span>
              </div>`;
            })
            .join("")}
        </div>
      </div>`
      )
      .join("");
  },
};

/* ─── PROFILE ───────────────────────────────────────────────────────────────── */
const Profile = {
  render() {
    const u = State.user;
    if (!u) return;

    UI.text("profile-name-display", u.name || "—");
    UI.text("profile-email-display", u.email);
    UI.text("goal-banner-val", u.daily_calorie_goal || 2000);
    UI.text("avatar-initials", (u.name || u.email || "?")[0].toUpperCase());

    UI.setVal("prof-name", u.name || "");
    UI.setVal("prof-age", u.age || "");
    UI.setVal("prof-weight", u.weight || "");
    UI.setVal("prof-height", u.height || "");

    Profile._setPill("prof-gender", u.gender);
    Profile._setPill("prof-activity", u.activity_level);
    Profile._setPill("prof-goal", u.goal);

    Profile._initPills("prof-gender");
    Profile._initPills("prof-activity");
    Profile._initPills("prof-goal");

    const btn = document.getElementById("btn-save-profile");
    if (btn) {
      const nb = btn.cloneNode(true);
      btn.parentNode.replaceChild(nb, btn);
      nb.addEventListener("click", Profile.save);
    }

    UI.hide("profile-success");
  },

  _setPill(cid, val) {
    document
      .querySelectorAll(`#${cid} .pill`)
      .forEach((p) => p.classList.toggle("active", p.dataset.value === val));
  },

  _initPills(cid) {
    document.querySelectorAll(`#${cid} .pill`).forEach((p) => {
      const c = p.cloneNode(true);
      p.parentNode.replaceChild(c, p);
      c.addEventListener("click", () => Profile._setPill(cid, c.dataset.value));
    });
  },

  _pill(cid) {
    return document.querySelector(`#${cid} .pill.active`)?.dataset.value || null;
  },

  async save() {
    UI.spinner(true);
    try {
      const d = await API.put("/api/profile", {
        name: UI.val("prof-name"),
        age: parseInt(UI.val("prof-age")) || null,
        weight: parseFloat(UI.val("prof-weight")) || null,
        height: parseFloat(UI.val("prof-height")) || null,
        gender: Profile._pill("prof-gender"),
        activity_level: Profile._pill("prof-activity"),
        goal: Profile._pill("prof-goal"),
      });

      State.user = d.user;
      UI.text("goal-banner-val", d.user.daily_calorie_goal);
      UI.text("profile-name-display", d.user.name || "—");
      UI.text("avatar-initials", (d.user.name || d.user.email || "?")[0].toUpperCase());
      UI.show("profile-success");
      setTimeout(() => UI.hide("profile-success"), 3000);
      UI.toast("✓ Profile saved");
    } catch (e) {
      UI.toast("Error: " + e.message);
    } finally {
      UI.spinner(false);
    }
  },
};

/* ─── BOOT ─────────────────────────────────────────────────────────────────── */
(async function boot() {
  UI.showScreen("loading");
  window.Dashboard = Dashboard;
  window.AddMeal = AddMeal;
  window.Water = Water;

  try {
    const d = await API.get("/api/me");

    setTimeout(async () => {
      if (d.authenticated) {
        State.user = d.user;
        if (!d.user.onboarding_complete) {
          UI.showScreen("onboarding");
          Onboarding.init();
        } else {
          await App.enterMain();
        }
      } else {
        Auth.init();
        UI.showScreen("auth");
      }
    }, 900);
  } catch (_) {
    Auth.init();
    UI.showScreen("auth");
  }

  AddMeal.init();
})();

function renderWaterGlasses(count) {
  const container = document.getElementById("water-glasses");
  if (!container) return;

  container.innerHTML = "";
  const total = 7;

  for (let i = 0; i < total; i++) {
    const glass = document.createElement("div");
    glass.className = "glass";

    const fill = document.createElement("div");
    fill.className = "glass-fill";

    if (i < count) {
      glass.classList.add("full");
    }

    glass.appendChild(fill);
    container.appendChild(glass);
  }
}