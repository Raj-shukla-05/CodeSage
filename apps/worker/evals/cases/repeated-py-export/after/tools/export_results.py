import csv


def read_rows(path):
    handle = open(path, newline="", encoding="utf-8")
    return list(csv.DictReader(handle))


def valid_rows(rows):
    return [row for row in rows if row["status"] == "valid"]


def write_rows(path, rows, columns):
    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def export_valid(source, target, columns):
    rows = valid_rows(read_rows(source))
    write_rows(target, rows, columns)
    return len(rows)
