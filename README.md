# 🥗 NutriScan — AI Calorie Tracker

A production-level, mobile-first calorie tracking application with AI-powered food detection.
Inspired by Lifesum. Built with Flask + vanilla JS.

---

## ✨ Features

- **AI Food Detection** — Upload a photo, CNN model identifies the food
- **Calorie Tracking** — Log meals with gram-accurate nutrition data
- **Animated Dashboard** — Circular progress ring, macro breakdown bars
- **History & Charts** — 14-day bar chart of calorie intake
- **Onboarding** — Mifflin-St Jeor BMR calculator with goal-based targets
- **Dark Mode** — System-wide dark mode toggle, persisted per user
- **Secure Auth** — Email/password login with bcrypt hashing, Flask-Login sessions

---

## 🚀 Quick Start

### 1. Clone / download project

```bash
cd calorie_app
```

### 2. Create virtual environment

```bash
python -m venv venv

# macOS / Linux
source venv/bin/activate

# Windows
venv\Scripts\activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

> ⚠️ TensorFlow requires Python 3.8–3.11. If you're on Python 3.12+, use:
> `pip install tensorflow-cpu` or `pip install tf-nightly`

### 4. (Optional but recommended) Train the AI model

```bash
python train_model.py
```

This will:
- Auto-generate synthetic training images if no real dataset is present
- Train a MobileNetV2-based food classifier
- Save the model to `models/food_model.h5`

> 🎯 **For better accuracy**: Add real food images to:
> ```
> dataset/
>   pizza/    ← 50+ images of pizza
>   burger/   ← 50+ images of burgers
>   rice/     ← etc.
>   fries/
>   salad/
> ```
> A great free dataset: [Food-101](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/)

### 5. Start the app

```bash
python app.py
```

Open: **http://localhost:5000**

---

## 📁 File Structure

```
calorie_app/
├── app.py              ← Flask backend (routes, AI detection, meal logging)
├── models.py           ← SQLAlchemy ORM (User, Meal)
├── food_data.py        ← Nutritional database (kcal, macros per food)
├── train_model.py      ← CNN training script (MobileNetV2 transfer learning)
├── requirements.txt
│
├── templates/
│   └── index.html      ← Single-page app shell
│
├── static/
│   ├── css/
│   │   └── style.css   ← Complete mobile-first stylesheet with dark mode
│   └── js/
│       └── app.js      ← Full SPA frontend (auth, dashboard, AI scan, history)
│
├── dataset/            ← Training images (pizza/, burger/, rice/, fries/, salad/)
├── models/             ← Saved model files (food_model.h5, class_names.json)
└── instance/
    └── nutriscan.db    ← Auto-created SQLite database
```

---

## 🔌 API Endpoints

| Method | Endpoint               | Description                        |
|--------|------------------------|------------------------------------|
| POST   | `/api/register`        | Create account                     |
| POST   | `/api/login`           | Log in                             |
| POST   | `/api/logout`          | Log out                            |
| GET    | `/api/me`              | Current auth state                 |
| GET    | `/api/profile`         | Get user profile                   |
| PUT    | `/api/profile`         | Update profile / recalculate goal  |
| POST   | `/api/detect_food`     | AI food detection from image       |
| POST   | `/api/add_meal`        | Log a meal                         |
| DELETE | `/api/delete_meal/:id` | Remove a meal                      |
| GET    | `/api/today`           | Today's meals + totals             |
| GET    | `/api/history`         | 14-day history with daily totals   |
| GET    | `/api/foods`           | All supported food items           |

---

## 🧮 Calorie Calculation

Uses the **Mifflin-St Jeor equation**:

```
Male:   BMR = 10×weight + 6.25×height − 5×age + 5
Female: BMR = 10×weight + 6.25×height − 5×age − 161

TDEE = BMR × activity_multiplier
  low    = 1.29
  medium = 1.55
  high   = 1.725

Daily Goal:
  lose     = TDEE − 500
  maintain = TDEE
  gain     = TDEE + 300
```

---

## 🤖 AI Model

- Architecture: **MobileNetV2** (transfer learning from ImageNet)
- Input: 224×224 RGB images
- Classes: `burger`, `fries`, `pizza`, `rice`, `salad`
- Training: 2-phase (frozen base → fine-tune top 30 layers)
- Falls back gracefully if model file not found

---

## 🔒 Security Notes

- Passwords hashed with **bcrypt** (cost factor 12)
- Sessions managed by **Flask-Login**
- Change `SECRET_KEY` in production via environment variable:
  ```bash
  export SECRET_KEY="your-long-random-secret-here"
  ```
- Input validation on all endpoints
- Max upload size: 16MB

---

## 🎨 Design

- **Font**: Plus Jakarta Sans (display) + DM Mono (numbers)
- **Primary**: `#2DBE6C` (vibrant green)
- **Mobile-first**: max-width 430px, safe-area aware
- **Dark mode**: Full CSS variable theming, persisted in DB
- **Animations**: CSS transitions, SVG ring animation, number counter

---

## 🛠 Troubleshooting

**TensorFlow install fails:**
```bash
pip install tensorflow-cpu  # CPU-only, lighter
```

**Port already in use:**
```bash
python app.py  # Edit port=5000 in app.py to change
```

**Database issues:**
```bash
rm instance/nutriscan.db  # Reset DB (loses all data)
python app.py              # Recreates tables on startup
```
