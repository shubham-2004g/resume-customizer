import time

from ai import genai, os, types

client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY"),
    http_options=types.HttpOptions(api_version="v1beta", timeout=30000),
)

print("Flash models on your key:")
for m in client.models.list():
    if "flash" in m.name:
        print(" ", m.name)

print()
for name in [
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
]:
    start = time.time()
    try:
        client.models.generate_content(model=name, contents="Say hi")
        print(name, "OK", round(time.time() - start, 1), "s")
    except Exception as e:
        print(name, "FAILED", type(e).__name__, getattr(e, "code", ""))