package wallet

import (
	"context"
	"database/sql"
)

// Store keeps balances in cents.
type Store struct {
	DB *sql.DB
}

// Balance returns the balance of one account.
func (s *Store) Balance(ctx context.Context, id string) (int64, error) {
	var cents int64
	err := s.DB.QueryRowContext(ctx, `SELECT cents FROM accounts WHERE id = $1`, id).Scan(&cents)
	return cents, err
}
