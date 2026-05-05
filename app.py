import io
import json
from datetime import date

import numpy as np
from flask import Flask, request, jsonify, render_template
from flask_login import LoginManager, login_user, logout_user, login_required, current_user
from flask_cors import CORS
from PIL import Image

from models import db, bcrypt, User, Meal, WaterLog
from food_data import FOOD_NUTRITION, get_nutrition

app = Flask(__name__)
app.config["SECRET_KEY"] = "secret"
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///nutriscan.db"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db.init_app(app)
bcrypt.init_app(app)
CORS(app, supports_credentials=True)

login_manager = LoginManager()
login_manager.init_app(app)

_model = None
_class_names = None


def _load_model():
    global _model, _class_names
    import tensorflow as tf

    _model = tf.keras.models.load_model("models/food_model.h5")

    with open("models/class_names.json", "r", encoding="utf-8") as f:
        raw = json.load(f)

    _class_names = {int(k): v for k, v in raw.items()}


def _predict_food(image_bytes):
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB").resize((224, 224))
    arr = np.expand_dims(np.array(img) / 255.0, axis=0)
    pred = _model.predict(arr, verbose=0)[0]
    idx = int(np.argmax(pred))

    return {
        "food_key": _class_names.get(idx, "pizza"),
        "confidence": float(pred[idx])
    }


@login_manager.user_loader
def load_user(user_id):
    return User.query.get(int(user_id))


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/me", methods=["GET"])
def me():
    if current_user.is_authenticated:
        return jsonify({
            "authenticated": True,
            "user": current_user.to_dict()
        })

    return jsonify({
        "authenticated": False
    })


@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json()

    if not data or "email" not in data or "password" not in data:
        return jsonify({"error": "Missing email or password"}), 400

    email = data["email"].strip().lower()
    password = data["password"]

    if User.query.filter_by(email=email).first():
        return jsonify({"error": "User already exists"}), 400

    user = User(email=email)
    user.set_password(password)

    db.session.add(user)
    db.session.commit()

    login_user(user)

    return jsonify({
        "user": user.to_dict(),
        "redirect": "/onboarding" if not user.onboarding_complete else "/"
    })


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json()

    if not data or "email" not in data or "password" not in data:
        return jsonify({"error": "Missing email or password"}), 400

    email = data["email"].strip().lower()
    password = data["password"]

    user = User.query.filter_by(email=email).first()

    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid email or password"}), 401

    login_user(user)

    return jsonify({
        "user": user.to_dict(),
        "redirect": "/onboarding" if not user.onboarding_complete else "/"
    })


@app.route("/api/logout", methods=["POST"])
@login_required
def logout():
    logout_user()
    return jsonify({"success": True})


@app.route("/api/profile", methods=["GET"])
@login_required
def profile():
    return jsonify({
        "user": current_user.to_dict()
    })


@app.route("/api/profile", methods=["PUT"])
@login_required
def update_profile():
    data = request.get_json()

    if not data:
        return jsonify({"error": "No data provided"}), 400

    for field in ["name", "weight", "height", "age", "gender", "activity_level", "goal", "dark_mode"]:
        if field in data:
            setattr(current_user, field, data[field])

    if all([
        current_user.name,
        current_user.weight,
        current_user.height,
        current_user.age,
        current_user.gender,
        current_user.activity_level,
        current_user.goal
    ]):
        current_user.onboarding_complete = True

    current_user.daily_calorie_goal = current_user.calculate_calorie_goal()

    db.session.commit()

    return jsonify({
        "user": current_user.to_dict()
    })


@app.route("/api/foods", methods=["GET"])
@login_required
def foods():
    result = []

    for key, info in FOOD_NUTRITION.items():
        result.append({
            "key": key,
            "label": info["label"],
            "emoji": info["emoji"],
            "kcal_per_100g": info["kcal"]
        })

    return jsonify({"foods": result})


@app.route("/api/detect_food", methods=["POST"])
@login_required
def detect_food():
    if "image" not in request.files:
        return jsonify({"error": "No image uploaded"}), 400

    file = request.files["image"]

    if not file or file.filename == "":
        return jsonify({"error": "Invalid image"}), 400

    result = _predict_food(file.read())

    if result["food_key"] not in FOOD_NUTRITION:
        return jsonify({"error": "Detected food not found in nutrition table"}), 400

    info = FOOD_NUTRITION[result["food_key"]]

    return jsonify({
        "food_key": result["food_key"],
        "food_name": info["label"],
        "emoji": info["emoji"],
        "kcal_per_100g": info["kcal"],
        "protein": info["protein"],
        "carbs": info["carbs"],
        "fat": info["fat"],
        "confidence": result["confidence"],
        "ai_used": True
    })


@app.route("/api/add_meal", methods=["POST"])
@login_required
def add_meal():
    data = request.get_json()

    if not data or "food_key" not in data or "grams" not in data:
        return jsonify({"error": "Missing food_key or grams"}), 400

    try:
        grams = float(data["grams"])
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid grams"}), 400

    if grams <= 0:
        return jsonify({"error": "Grams must be greater than 0"}), 400

    nutrition = get_nutrition(data["food_key"], grams)

    meal = Meal(
        user_id=current_user.id,
        food_name=nutrition["food_name"],
        grams=grams,
        calories=nutrition["calories"],
        protein=nutrition["protein"],
        carbs=nutrition["carbs"],
        fat=nutrition["fat"],
        meal_type=data.get("meal_type", "snack"),
        ai_detected=data.get("ai_detected", False),
        ai_confidence=data.get("ai_confidence")
    )

    db.session.add(meal)
    db.session.commit()

    return jsonify({
        "success": True,
        "meal": meal.to_dict()
    })


@app.route("/api/today", methods=["GET"])
@login_required
def today():
    meals = Meal.query.filter_by(
        user_id=current_user.id,
        log_date=date.today()
    ).order_by(Meal.logged_at.desc()).all()

    totals = {
        "calories": round(sum(m.calories for m in meals), 1),
        "protein": round(sum(m.protein or 0 for m in meals), 1),
        "carbs": round(sum(m.carbs or 0 for m in meals), 1),
        "fat": round(sum(m.fat or 0 for m in meals), 1),
    }

    calorie_goal = current_user.daily_calorie_goal or 2000
    macro_goals = current_user.calculate_macro_goals()

    water = WaterLog.query.filter_by(
        user_id=current_user.id,
        log_date=date.today()
    ).first()

    water_glasses = water.glasses if water else 0

    return jsonify({
        "meals": [m.to_dict() for m in meals],
        "totals": totals,
        "goal": calorie_goal,
        "remaining": round(calorie_goal - totals["calories"], 1),
        "progress_pct": round((totals["calories"] / calorie_goal) * 100, 1) if calorie_goal > 0 else 0,
        "protein_goal": macro_goals["protein_goal"],
        "carbs_goal": macro_goals["carbs_goal"],
        "fat_goal": macro_goals["fat_goal"],
        "water_glasses": water_glasses,
        "water_goal": 8
    })


@app.route("/api/water", methods=["GET"])
@login_required
def get_water():
    water = WaterLog.query.filter_by(
        user_id=current_user.id,
        log_date=date.today()
    ).first()

    return jsonify({
        "glasses": water.glasses if water else 0,
        "goal": 8
    })


@app.route("/api/water", methods=["POST"])
@login_required
def add_water():
    water = WaterLog.query.filter_by(
        user_id=current_user.id,
        log_date=date.today()
    ).first()

    if not water:
        water = WaterLog(user_id=current_user.id, log_date=date.today(), glasses=0)
        db.session.add(water)

    water.glasses += 1
    db.session.commit()

    return jsonify({
        "glasses": water.glasses,
        "goal": 8
    })


@app.route("/api/history", methods=["GET"])
@login_required
def history():
    days = int(request.args.get("days", 14))
    result = []

    for i in range(days):
        day = date.today().fromordinal(date.today().toordinal() - i)
        meals = Meal.query.filter_by(user_id=current_user.id, log_date=day).order_by(Meal.logged_at.asc()).all()

        totals = {
            "calories": round(sum(m.calories for m in meals), 1),
            "protein": round(sum(m.protein or 0 for m in meals), 1),
            "carbs": round(sum(m.carbs or 0 for m in meals), 1),
            "fat": round(sum(m.fat or 0 for m in meals), 1),
            "meal_count": len(meals)
        }

        if i == 0:
            label = "Today"
        elif i == 1:
            label = "Yesterday"
        else:
            label = day.strftime("%a")

        result.append({
            "date": day.isoformat(),
            "label": label,
            "totals": totals,
            "meals": [m.to_dict() for m in meals]
        })

    return jsonify({
        "history": list(reversed(result)),
        "goal": current_user.daily_calorie_goal or 2000
    })


@app.route("/api/delete_meal/<int:meal_id>", methods=["DELETE"])
@login_required
def delete_meal(meal_id):
    meal = Meal.query.filter_by(id=meal_id, user_id=current_user.id).first()

    if not meal:
        return jsonify({"error": "Meal not found"}), 404

    db.session.delete(meal)
    db.session.commit()

    return jsonify({"success": True})


def create_tables():
    with app.app_context():
        db.create_all()


if __name__ == "__main__":
    create_tables()
    _load_model()
    app.run(debug=True)