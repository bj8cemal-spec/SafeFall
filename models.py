from datetime import datetime, date
from flask_sqlalchemy import SQLAlchemy
from flask_bcrypt import Bcrypt
from flask_login import UserMixin

db = SQLAlchemy()
bcrypt = Bcrypt()


class User(UserMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(150), unique=True, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)

    name = db.Column(db.String(100))
    weight = db.Column(db.Float)
    height = db.Column(db.Float)
    age = db.Column(db.Integer)
    gender = db.Column(db.String(10))
    activity_level = db.Column(db.String(10))
    goal = db.Column(db.String(10))
    daily_calorie_goal = db.Column(db.Integer)

    onboarding_complete = db.Column(db.Boolean, default=False)
    dark_mode = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    meals = db.relationship("Meal", backref="user", cascade="all, delete-orphan")
    water_logs = db.relationship("WaterLog", backref="user", cascade="all, delete-orphan")

    def set_password(self, password):
        self.password_hash = bcrypt.generate_password_hash(password).decode("utf-8")

    def check_password(self, password):
        return bcrypt.check_password_hash(self.password_hash, password)

    def calculate_calorie_goal(self):
        if not all([self.weight, self.height, self.age, self.gender, self.activity_level, self.goal]):
            return 2000

        if self.gender == "male":
            bmr = 10 * self.weight + 6.25 * self.height - 5 * self.age + 5
        else:
            bmr = 10 * self.weight + 6.25 * self.height - 5 * self.age - 161

        multipliers = {"low": 1.29, "medium": 1.55, "high": 1.725}
        tdee = bmr * multipliers.get(self.activity_level, 1.55)

        adjustments = {"lose": -500, "maintain": 0, "gain": 300}
        return max(1200, int(round(tdee + adjustments.get(self.goal, 0))))

    def calculate_macro_goals(self):
        w = self.weight or 70
        kcal = self.daily_calorie_goal or self.calculate_calorie_goal()

        protein = round(w * 2.0, 1)
        fat = round(w * 0.8, 1)
        carbs = round(max(0, (kcal - protein * 4 - fat * 9) / 4), 1)

        return {
            "protein_goal": protein,
            "fat_goal": fat,
            "carbs_goal": carbs
        }

    def to_dict(self):
        return {
            "id": self.id,
            "email": self.email,
            "name": self.name,
            "weight": self.weight,
            "height": self.height,
            "age": self.age,
            "gender": self.gender,
            "activity_level": self.activity_level,
            "goal": self.goal,
            "daily_calorie_goal": self.daily_calorie_goal,
            "onboarding_complete": self.onboarding_complete,
            "dark_mode": self.dark_mode
        }


class Meal(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)

    food_name = db.Column(db.String(100), nullable=False)
    grams = db.Column(db.Float, nullable=False)
    calories = db.Column(db.Float, nullable=False)

    protein = db.Column(db.Float)
    carbs = db.Column(db.Float)
    fat = db.Column(db.Float)

    meal_type = db.Column(db.String(20), default="snack")
    ai_detected = db.Column(db.Boolean, default=False)
    ai_confidence = db.Column(db.Float)

    logged_at = db.Column(db.DateTime, default=datetime.utcnow)
    log_date = db.Column(db.Date, default=date.today)

    def to_dict(self):
        return {
            "id": self.id,
            "food_name": self.food_name,
            "grams": self.grams,
            "calories": self.calories,
            "protein": self.protein,
            "carbs": self.carbs,
            "fat": self.fat,
            "meal_type": self.meal_type,
            "ai_detected": self.ai_detected,
            "ai_confidence": self.ai_confidence,
            "logged_at": self.logged_at.strftime("%H:%M"),
            "log_date": self.log_date.isoformat()
        }


class WaterLog(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)
    log_date = db.Column(db.Date, default=date.today)
    glasses = db.Column(db.Integer, default=0)