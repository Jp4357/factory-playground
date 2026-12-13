async def classify(text):
    return {"category": "billing" if "charge" in text else "other"}
