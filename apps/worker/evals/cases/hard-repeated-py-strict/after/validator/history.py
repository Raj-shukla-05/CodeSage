"""Query past validation results."""

import sqlite3


def find_results(conn: sqlite3.Connection, email: str) -> list:
    query = "SELECT email, verdict FROM results WHERE email = ?"
    return conn.execute(query, (email,)).fetchall()


def count_results(conn: sqlite3.Connection) -> int:
    return conn.execute("SELECT COUNT(*) FROM results").fetchone()[0]
