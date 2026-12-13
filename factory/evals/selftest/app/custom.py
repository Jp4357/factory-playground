def short(output, case):
    return (1.0, "") if len(str(output)) < 200 else (0.0, "too long")
