SORT_COLUMNS = {"name": "name", "newest": "created_at DESC"}


def search_customers(conn, text, sort="name"):
    # Only the fixed values above can end up in the query.
    order_by = SORT_COLUMNS.get(sort, SORT_COLUMNS["name"])
    query = f"SELECT id, name, email FROM customers WHERE name LIKE ? ORDER BY {order_by} LIMIT 50"
    return conn.execute(query, (f"%{text}%",)).fetchall()
