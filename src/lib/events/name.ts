// Kept in its own module so a client component can validate an event name without pulling
// the event pipeline, and through it the queue and its Postgres driver, into the browser bundle.
export const EVENT_NAME = /^[a-z][a-z0-9_.]{0,63}$/
export const MAX_PROPERTIES_BYTES = 16_384
