SORT_COLUMNS = {"name": "name", "newest": "created_at DESC"}


def search_customers(conn, text):
    query = "SELECT id, name, email FROM customers WHERE name LIKE ? ORDER BY name LIMIT 50"
    return conn.execute(query, (f"%{text}%",)).fetchall()
