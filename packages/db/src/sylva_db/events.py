"""Canal Redis de progression d'un run (pub/sub)."""

import uuid


def channel_for(run_id: uuid.UUID | str) -> str:
    return f"sylva:run:{run_id}"
