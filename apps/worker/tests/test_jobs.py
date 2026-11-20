import json

import fakeredis
from rq import Queue, SimpleWorker
from worker import cli, jobs


def test_ping_job():
    assert jobs.ping()["pong"] == "ok"


def test_ping_through_rq_queue():
    conn = fakeredis.FakeRedis()
    q = Queue("sylva", connection=conn)
    job = q.enqueue(jobs.ping)
    SimpleWorker([q], connection=conn).work(burst=True)
    job.refresh()
    assert job.is_finished
    assert job.return_value()["pong"] == "ok"


def test_cli_ping(capsys):
    assert cli.main(["ping"]) == 0
    assert json.loads(capsys.readouterr().out)["pong"] == "ok"


def test_cli_process_parses_args():
    args = cli.build_parser().parse_args(["process", "--parcel", "p.geojson", "--out", "out"])
    assert args.command == "process" and args.source == "cloud"
