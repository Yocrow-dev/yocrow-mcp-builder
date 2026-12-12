import os
import time

from .errors import ApiError

PER_MINUTE = int(os.environ.get("RATE_LIMIT_PER_MINUTE", "60"))
_windows: dict[str, list[float]] = {}


# Counts are kept in memory, so each server instance limits on its own. Use a shared store such as Redis when running several instances.
def rate_limit(caller: str) -> None:
    now = time.monotonic()
    window = _windows.get(caller)
    if window is None or now - window[0] >= 60:
        if len(_windows) > 10_000:
            _windows.clear()
        _windows[caller] = [now, 1]
        return
    window[1] += 1
    if window[1] > PER_MINUTE:
        wait = int(window[0] + 60 - now) + 1
        raise ApiError(f"Rate limit of {PER_MINUTE} calls per minute reached. Retry in {wait} seconds.")
