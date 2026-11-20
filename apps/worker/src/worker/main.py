"""Point d'entrée du processus worker : consomme la file RQ."""

import logging

from redis import Redis
from rq import Queue, Worker

from worker.settings import get_settings


def run() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = get_settings()
    conn = Redis.from_url(settings.redis_url)
    Worker([Queue(settings.queue_name, connection=conn)], connection=conn).work()


if __name__ == "__main__":
    run()
