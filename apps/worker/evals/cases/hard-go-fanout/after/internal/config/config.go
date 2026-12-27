package config

// Config is read from the environment at start.
type Config struct {
	Mirrors []string
	// TimeoutSeconds limits one download from all mirrors together.
	TimeoutSeconds int
}
