from datetime import datetime, timedelta, timezone

from .config import LIBYA_UTC_OFFSET_HOURS


def now_local() -> datetime:
    """التوقيت المحلي لليبيا كـ naive datetime (كل المواعيد تُخزَّن محلية)."""
    return (datetime.now(timezone.utc) + timedelta(hours=LIBYA_UTC_OFFSET_HOURS)).replace(tzinfo=None)
