import hashlib
import os
from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import FastAPI
from pydantic import AliasChoices, BaseModel, ConfigDict, Field

app = FastAPI(title="食刻智能推荐 Agent", version="1.0.0")


class Profile(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    nickname: str = "朋友"
    gender: str = "female"
    age: int = 28
    height_cm: float = Field(default=165, validation_alias=AliasChoices("heightCm", "height_cm"))
    weight_kg: float = Field(default=55, validation_alias=AliasChoices("weightKg", "weight_kg"))
    activity_level: str = Field(default="light", validation_alias=AliasChoices("activityLevel", "activity_level"))
    goal: str = "balanced"
    health_conditions: str = Field(default="", validation_alias=AliasChoices("healthConditions", "health_conditions"))
    allergies: str = ""
    favorite_cuisines: str = Field(default="", validation_alias=AliasChoices("favoriteCuisines", "favorite_cuisines"))
    disliked_foods: str = Field(default="", validation_alias=AliasChoices("dislikedFoods", "disliked_foods"))


class Meal(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    meal_date: date = Field(validation_alias=AliasChoices("mealDate", "meal_date"))
    meal_type: str = Field(validation_alias=AliasChoices("mealType", "meal_type"))
    food_name: str = Field(validation_alias=AliasChoices("foodName", "food_name"))
    portion: str = "适量"
    estimated_calories: Optional[int] = Field(default=None, validation_alias=AliasChoices("estimatedCalories", "estimated_calories"))


class RecommendRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    profile: Profile
    recent_meals: list[Meal] = Field(default_factory=list, validation_alias=AliasChoices("recentMeals", "recent_meals"))
    meal_type: Literal["breakfast", "lunch", "dinner", "snack"] = Field(default="lunch", validation_alias=AliasChoices("mealType", "meal_type"))
    recommend_date: date = Field(default_factory=date.today, validation_alias=AliasChoices("recommendDate", "recommend_date"))
    variation: int = 0
    excluded_dish: str = Field(default="", validation_alias=AliasChoices("excludedDish", "excluded_dish"))


class Alternative(BaseModel):
    name: str
    calories: int
    reason: str


class Recommendation(BaseModel):
    dish_name: str = Field(alias="dishName")
    subtitle: str
    cuisine: str
    meal_type: str = Field(alias="mealType")
    cooking_method: str = Field(alias="cookingMethod")
    calories: int
    protein: int
    carbs: int
    fat: int
    reasons: list[str]
    ingredients: list[str]
    alternatives: list[Alternative]
    agent_mode: str = Field(default="rules", alias="agentMode")
    notice: str = ""
    model_config = ConfigDict(populate_by_name=True)


DISHES = [
    dict(name="香煎鸡胸藜麦能量碗", cuisine="轻食", method="少油煎制", calories=486, protein=42, carbs=49, fat=14, ingredients=["鸡胸肉", "藜麦", "西兰花", "圣女果", "玉米"], meals=["lunch", "dinner"], subtitle="高蛋白与慢碳水的清爽组合"),
    dict(name="清蒸鲈鱼配糙米饭", cuisine="粤菜", method="清蒸", calories=520, protein=39, carbs=55, fat=12, ingredients=["鲈鱼", "糙米", "菜心", "姜", "葱"], meals=["lunch", "dinner"], subtitle="优质蛋白，清淡却有满足感"),
    dict(name="番茄豆腐菌菇煲", cuisine="家常菜", method="炖煮", calories=395, protein=25, carbs=38, fat=15, ingredients=["番茄", "北豆腐", "金针菇", "香菇", "小白菜"], meals=["lunch", "dinner"], subtitle="植物蛋白搭配多种膳食纤维"),
    dict(name="彩椒牛肉荞麦面", cuisine="家常菜", method="快炒", calories=545, protein=36, carbs=61, fat=17, ingredients=["瘦牛肉", "荞麦面", "彩椒", "洋葱", "菠菜"], meals=["lunch", "dinner"], subtitle="补铁蛋白与粗粮主食一碗搞定"),
    dict(name="虾仁滑蛋杂粮饭", cuisine="粤菜", method="少油滑炒", calories=508, protein=35, carbs=57, fat=15, ingredients=["虾仁", "鸡蛋", "杂粮米", "芦笋", "胡萝卜"], meals=["lunch", "dinner"], subtitle="软嫩鲜香，营养密度刚刚好"),
    dict(name="韩式金枪鱼拌饭", cuisine="韩式", method="凉拌", calories=536, protein=32, carbs=68, fat=15, ingredients=["水浸金枪鱼", "米饭", "菠菜", "豆芽", "海苔", "鸡蛋"], meals=["lunch", "dinner"], subtitle="多种蔬菜让主食更有层次感"),
    dict(name="日式照烧鸡腿定食", cuisine="日式", method="少油煎烤", calories=585, protein=38, carbs=62, fat=20, ingredients=["去皮鸡腿", "米饭", "西兰花", "南瓜", "照烧汁"], meals=["lunch", "dinner"], subtitle="控制酱汁，也能享受浓郁风味"),
    dict(name="麻酱鸡丝凉面", cuisine="川味", method="凉拌", calories=560, protein=34, carbs=66, fat=18, ingredients=["鸡胸肉", "全麦面", "黄瓜", "胡萝卜", "芝麻酱"], meals=["lunch", "dinner"], subtitle="爽脆蔬菜搭配鸡丝和全麦面"),
    dict(name="燕麦蓝莓酸奶碗", cuisine="轻食", method="免烹", calories=365, protein=23, carbs=49, fat=10, ingredients=["无糖酸奶", "燕麦", "蓝莓", "香蕉", "核桃"], meals=["breakfast", "snack"], subtitle="益生菌、膳食纤维与抗氧化莓果"),
    dict(name="菠菜鸡蛋全麦三明治", cuisine="轻食", method="少油煎制", calories=398, protein=25, carbs=43, fat=15, ingredients=["全麦吐司", "鸡蛋", "菠菜", "番茄", "芝士"], meals=["breakfast"], subtitle="通勤日也能从容吃完的均衡早餐"),
    dict(name="南瓜小米粥配茶叶蛋", cuisine="中式", method="熬煮", calories=352, protein=17, carbs=54, fat=8, ingredients=["小米", "南瓜", "鸡蛋", "凉拌黄瓜"], meals=["breakfast"], subtitle="温和好消化，开启轻盈的一天"),
    dict(name="牛油果鸡蛋开放吐司", cuisine="西式", method="免烹", calories=420, protein=20, carbs=39, fat=22, ingredients=["全麦吐司", "牛油果", "鸡蛋", "小番茄", "芝麻菜"], meals=["breakfast"], subtitle="好脂肪与蛋白质的元气组合"),
    dict(name="冬瓜海带排骨小碗", cuisine="家常菜", method="清炖", calories=465, protein=33, carbs=43, fat=18, ingredients=["猪排骨", "冬瓜", "海带", "糙米饭"], meals=["lunch", "dinner"], subtitle="清炖少油，汤菜主食合理搭配"),
    dict(name="孜然烤三文鱼配时蔬", cuisine="西式", method="烤制", calories=535, protein=39, carbs=35, fat=26, ingredients=["三文鱼", "红薯", "芦笋", "彩椒"], meals=["lunch", "dinner"], subtitle="补充 Omega-3 与丰富蔬菜"),
    dict(name="低油版宫保鸡丁糙米饭", cuisine="川味", method="少油快炒", calories=550, protein=38, carbs=57, fat=19, ingredients=["鸡胸肉", "糙米", "黄瓜", "胡萝卜", "花生"], meals=["lunch", "dinner"], subtitle="保留经典风味，减少油和糖"),
    dict(name="桂花香芋牛奶燕麦杯", cuisine="中式", method="熬煮", calories=380, protein=19, carbs=55, fat=10, ingredients=["低脂牛奶", "燕麦", "香芋", "桂花"], meals=["breakfast", "snack"], subtitle="奶香绵密，提供持久饱腹感"),
]

MEAL_NAMES = {"breakfast": "早餐", "lunch": "午餐", "dinner": "晚餐", "snack": "加餐"}
GOAL_NAMES = {"balanced": "均衡饮食", "lose": "温和减脂", "gain": "健康增重", "muscle": "增肌塑形"}


def env_value(*names: str, default: str = "") -> str:
    """按顺序取第一个非空环境变量，兼容自定义命名与 OPENAI_* 旧命名。"""
    for name in names:
        value = os.getenv(name)
        if value and value.strip():
            return value.strip()
    return default


def llm_api_key() -> str:
    # OEPN_API_KEY 是常见拼写笔误，一并兼容
    return env_value("LLM_API_KEY", "OPEN_API_KEY", "OEPN_API_KEY", "OPENAI_API_KEY")


def llm_base_url() -> str:
    raw = env_value("LLM_BASE_URL", "OPEN_BASE_URL", "OPENAI_BASE_URL")
    if not raw:
        return ""
    # 允许直接填完整的 /v2/chat/completions 地址：ChatOpenAI 会自动追加该路径，这里先剥掉避免重复
    normalized = raw.rstrip("/")
    if normalized.endswith("/chat/completions"):
        normalized = normalized[: -len("/chat/completions")]
    return normalized


def llm_model() -> str:
    return env_value("LLM_MODEL", "OPENAI_MODEL", default="gpt-4o-mini")


def llm_temperature() -> float:
    try:
        return max(0.0, min(2.0, float(env_value("LLM_TEMPERATURE", default="0.2"))))
    except ValueError:
        return 0.2


def split_terms(value: str) -> list[str]:
    return [item.strip().lower() for item in value.replace("，", ",").replace("、", ",").split(",") if item.strip()]


def daily_target(profile: Profile) -> int:
    if profile.gender == "male":
        bmr = 10 * profile.weight_kg + 6.25 * profile.height_cm - 5 * profile.age + 5
    elif profile.gender == "female":
        bmr = 10 * profile.weight_kg + 6.25 * profile.height_cm - 5 * profile.age - 161
    else:
        bmr = 10 * profile.weight_kg + 6.25 * profile.height_cm - 5 * profile.age - 78
    factor = {"sedentary": 1.2, "light": 1.375, "moderate": 1.55, "high": 1.725}.get(profile.activity_level, 1.375)
    goal_factor = {"lose": 0.85, "gain": 1.10, "muscle": 1.05}.get(profile.goal, 1.0)
    return max(1200, round(bmr * factor * goal_factor))


def rule_recommend(request: RecommendRequest, notice: str) -> Recommendation:
    profile = request.profile
    blocked = split_terms(profile.allergies + "," + profile.disliked_foods)
    favorites = split_terms(profile.favorite_cuisines)
    yesterday = request.recommend_date - timedelta(days=1)
    yesterday_foods = [m.food_name for m in request.recent_meals if m.meal_date == yesterday]
    recent_names = [m.food_name for m in request.recent_meals]
    fraction = {"breakfast": 0.25, "lunch": 0.35, "dinner": 0.30, "snack": 0.10}[request.meal_type]
    target = round(daily_target(profile) * fraction)

    def is_blocked(dish: dict) -> bool:
        haystack = (dish["name"] + "".join(dish["ingredients"])).lower()
        return any(term in haystack for term in blocked) or dish["name"] == request.excluded_dish

    candidates = [d for d in DISHES if request.meal_type in d["meals"] and not is_blocked(d)]
    if not candidates:
        candidates = [d for d in DISHES if request.meal_type in d["meals"] and d["name"] != request.excluded_dish]

    def score(dish: dict) -> float:
        value = -abs(dish["calories"] - target) * 0.45
        if any(fav and fav in dish["cuisine"] for fav in favorites):
            value += 85
        if profile.goal in ("lose", "muscle"):
            value += dish["protein"] * 1.6 - dish["fat"] * 1.2
        if any(word in profile.health_conditions for word in ["高血压", "血脂", "心血管"]):
            value += 35 if dish["method"] in ("清蒸", "清炖", "炖煮", "免烹") else -30
        if "糖尿病" in profile.health_conditions:
            value += 25 if any(x in dish["ingredients"] for x in ["糙米", "藜麦", "荞麦面", "全麦吐司"]) else -25
        for meal in request.recent_meals:
            same = dish["name"] in meal.food_name or meal.food_name in dish["name"]
            shared = sum(1 for ingredient in dish["ingredients"][:2] if ingredient in meal.food_name)
            if same or shared:
                days_ago = (request.recommend_date - meal.meal_date).days
                value -= 1000 if days_ago <= 1 else (220 if days_ago <= 3 else 70)
        digest = hashlib.sha256(f"{dish['name']}:{request.variation}".encode()).hexdigest()
        value += int(digest[:5], 16) % 35 if request.variation else 0
        return value

    ranked = sorted(candidates, key=score, reverse=True)
    selected = ranked[0]
    alternatives = [Alternative(name=d["name"], calories=d["calories"], reason=f"{d['protein']}g 蛋白质 · {d['method']}") for d in ranked[1:3]]
    reasons = [f"按你的“{GOAL_NAMES.get(profile.goal, '均衡饮食')}”目标，将这餐控制在约 {target} kcal 附近"]
    if yesterday_foods:
        reasons.append(f"已避开昨天记录的「{'、'.join(yesterday_foods[:2])}」，降低连续重复")
    else:
        reasons.append("近 7 天饮食记录已纳入排序，近期重复越多的菜品优先级越低")
    reasons.append(f"蛋白质约 {selected['protein']}g，搭配主食和蔬菜，兼顾饱腹感与营养多样性")
    if favorites:
        reasons.append(f"结合你偏好的「{'、'.join(favorites[:3])}」风味进行选择")
    return Recommendation(
        dishName=selected["name"], subtitle=selected["subtitle"], cuisine=selected["cuisine"],
        mealType=MEAL_NAMES[request.meal_type], cookingMethod=selected["method"], calories=selected["calories"],
        protein=selected["protein"], carbs=selected["carbs"], fat=selected["fat"], reasons=reasons,
        ingredients=selected["ingredients"], alternatives=alternatives, agentMode="rules", notice=notice,
    )


class ConstraintError(ValueError):
    """模型给出的结果违反了过敏/忌口/不重复等硬性约束，可携带违规词用于重试。"""

    def __init__(self, message: str, terms: list[str] | None = None):
        super().__init__(message)
        self.terms = terms or []


def model_recommend(request: RecommendRequest, extra_bans: list[str] | None = None) -> Recommendation:
    from langchain_core.output_parsers import PydanticOutputParser
    from langchain_core.prompts import ChatPromptTemplate
    from langchain_openai import ChatOpenAI

    parser = PydanticOutputParser(pydantic_object=Recommendation)
    llm_kwargs: dict = {}
    # 推理型模型默认会先输出很长的思考链；推荐场景只要结论，关掉可显著缩短耗时
    if env_value("LLM_THINKING", default="disabled") == "disabled":
        llm_kwargs["extra_body"] = {"thinking": {"type": "disabled"}}
    llm = ChatOpenAI(
        model=llm_model(),
        api_key=llm_api_key(),
        base_url=llm_base_url() or None,
        temperature=llm_temperature(),
        timeout=float(env_value("LLM_TIMEOUT", default="180")),
        max_retries=1,
        **llm_kwargs,
    )
    banned = split_terms(request.profile.allergies + "," + request.profile.disliked_foods)
    extra = [t for t in (extra_bans or []) if t and t not in banned]
    prompt = ChatPromptTemplate.from_messages([
        ("system", "你是严谨的中文营养搭配助手，不是医生。根据用户档案与近7天饮食，推荐一道具体可执行的一人份餐食。"
                   "必须避免昨天吃过的相同菜品，降低近3天高频食材的重复，尊重过敏和忌口。营养数字要合理且自洽。"
                   "推荐需符合目标餐次，不夸大健康效果。只输出符合格式的 JSON。\n{format_instructions}"),
        ("human", "推荐日期：{date}；餐次：{meal_type}；换一批序号：{variation}；本轮排除：{excluded}\n"
                  "用户档案：{profile}\n近期饮食：{meals}\n参考每日热量估算：{daily_target} kcal。\n"
                  "严禁出现以下食材及其制品：{banned}。{extra_hint}"
                  "请给出推荐理由、主要食材和两个替代选项。"),
    ])
    chain = prompt | llm | parser
    result = chain.invoke({
        "format_instructions": parser.get_format_instructions(), "date": request.recommend_date.isoformat(),
        "meal_type": MEAL_NAMES[request.meal_type], "variation": request.variation,
        "excluded": request.excluded_dish or "无", "profile": request.profile.model_dump_json(by_alias=True),
        "meals": "[" + ",".join(m.model_dump_json(by_alias=True) for m in request.recent_meals) + "]",
        "daily_target": daily_target(request.profile),
        "banned": "、".join(banned) if banned else "无",
        "extra_hint": f"上一次生成的结果因含有「{'、'.join(extra)}」被驳回，这次必须换掉这些食材及相近菜品。" if extra else "",
    })
    result.agent_mode = "model"
    result.meal_type = MEAL_NAMES[request.meal_type]
    result.notice = "由 LangChain 调用大模型生成，并结合近 7 天记录进行约束"
    content = (result.dish_name + "".join(result.ingredients)).lower()
    hits = [term for term in banned if term in content]
    if hits:
        raise ConstraintError("模型结果包含过敏或忌口食材", hits)
    yesterday_names = [m.food_name for m in request.recent_meals if m.meal_date == request.recommend_date - timedelta(days=1)]
    if any(result.dish_name in name or name in result.dish_name for name in yesterday_names):
        raise ConstraintError("模型结果重复了昨天的菜品", [result.dish_name])
    return result


@app.get("/health")
def health():
    return {
        "status": "ok",
        "agent": "shike-langchain",
        "model_configured": bool(llm_api_key()),
        "model": llm_model() if llm_api_key() else None,
        "base_url": llm_base_url() or "https://api.openai.com/v1",
        "temperature": llm_temperature(),
    }


@app.post("/recommend", response_model=Recommendation, response_model_by_alias=True)
def recommend(request: RecommendRequest):
    if not llm_api_key():
        return rule_recommend(request, "当前为营养规则引擎演示；配置 LLM_API_KEY 后自动启用 LangChain 大模型推荐")
    extra_bans: list[str] = []
    last_error = ""
    for _ in range(2):
        try:
            return model_recommend(request, extra_bans)
        except ConstraintError as exc:
            last_error = str(exc)
            extra_bans = list(dict.fromkeys(extra_bans + exc.terms))
        except Exception as exc:  # 网络、鉴权、解析失败等，不再重试
            last_error = f"{type(exc).__name__}: {str(exc)[:100]}"
            break
    return rule_recommend(request, f"模型未给出合规结果（{last_error}），本次已使用营养规则引擎生成建议")
