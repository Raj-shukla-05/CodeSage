package wallet

import (
	"context"
	"database/sql"
	"errors"
)

// ErrTooLittle means the sender can't pay the amount.
var ErrTooLittle = errors.New("balance too low")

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

// Transfer moves money between two accounts.
func (s *Store) Transfer(ctx context.Context, from, to string, cents int64) error {
	if cents <= 0 {
		return errors.New("amount must be positive")
	}
	res, err := s.DB.ExecContext(ctx,
		`UPDATE accounts SET cents = cents - $1 WHERE id = $2 AND cents >= $1`, cents, from)
	if err != nil {
		return err
	}
	changed, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if changed == 0 {
		return ErrTooLittle
	}
	_, err = s.DB.ExecContext(ctx, `UPDATE accounts SET cents = cents + $1 WHERE id = $2`, cents, to)
	return err
}
