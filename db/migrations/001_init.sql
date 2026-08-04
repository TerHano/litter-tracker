-- Litter-Robot 4 tracking schema.
--
-- Written by the Python ingester only. The .NET API should treat these tables
-- as read-only and scaffold its EF Core model from here, so there is exactly
-- one migration system.

CREATE TABLE robots (
    id            text PRIMARY KEY,
    serial        text,
    name          text,
    model         text,
    setup_date    timestamptz,
    timezone      text,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at  timestamptz NOT NULL DEFAULT now()
);

-- Append-only history of unit state. A row is written only when one of the
-- tracked columns actually changes, so the websocket's chatty heartbeat
-- updates don't bloat the table.
CREATE TABLE robot_states (
    id                       bigserial PRIMARY KEY,
    robot_id                 text NOT NULL REFERENCES robots (id),
    observed_at              timestamptz NOT NULL,
    status_code              text,
    status_text              text,
    is_online                boolean,
    is_sleeping              boolean,
    litter_level             double precision,
    litter_level_calculated  double precision,
    litter_level_state       text,
    waste_drawer_level       double precision,
    is_waste_drawer_full     boolean,
    cycle_count              integer,
    cycles_after_drawer_full integer,
    cycle_capacity           integer,
    scoops_saved_count       integer,
    pet_weight               double precision,
    power_status             text,
    firmware                 text,
    hopper_status            text,
    is_hopper_removed        boolean,
    globe_motor_fault_status text,
    usb_fault_status         text,
    wifi_mode_status         text,
    state_hash               text NOT NULL,
    raw                      jsonb NOT NULL,
    recorded_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX robot_states_robot_observed_idx
    ON robot_states (robot_id, observed_at DESC);

-- Discrete activity events (cat detected, clean cycle, drawer full, faults).
-- This is what you'll actually chart: one CAT_DETECTED per visit.
CREATE TABLE robot_events (
    id          bigserial PRIMARY KEY,
    robot_id    text NOT NULL REFERENCES robots (id),
    occurred_at timestamptz NOT NULL,
    action_code text NOT NULL,
    action_text text,
    raw         jsonb,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT robot_events_unique UNIQUE (robot_id, occurred_at, action_code)
);

CREATE INDEX robot_events_robot_occurred_idx
    ON robot_events (robot_id, occurred_at DESC);
CREATE INDEX robot_events_action_idx
    ON robot_events (action_code, occurred_at DESC);

CREATE TABLE pets (
    id                  text PRIMARY KEY,
    name                text,
    pet_type            text,
    breed               text,
    gender              text,
    birthday            date,
    adoption_date       date,
    is_fixed            boolean,
    is_active           boolean,
    environment_type    text,
    diet                text,
    weight              double precision,
    last_weight_reading double precision,
    raw                 jsonb NOT NULL,
    first_seen_at       timestamptz NOT NULL DEFAULT now(),
    last_seen_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pet_weight_readings (
    id          bigserial PRIMARY KEY,
    pet_id      text NOT NULL REFERENCES pets (id),
    recorded_at timestamptz NOT NULL,
    weight      double precision NOT NULL,
    CONSTRAINT pet_weight_readings_unique UNIQUE (pet_id, recorded_at)
);

CREATE INDEX pet_weight_readings_pet_idx
    ON pet_weight_readings (pet_id, recorded_at DESC);

-- Ingest health. Expose this through the API: if the newest successful run is
-- hours old, Whisker changed something and the ingester is blind.
CREATE TABLE sync_runs (
    id             bigserial PRIMARY KEY,
    mode           text NOT NULL,
    started_at     timestamptz NOT NULL DEFAULT now(),
    finished_at    timestamptz,
    events_written integer NOT NULL DEFAULT 0,
    states_written integer NOT NULL DEFAULT 0,
    weights_written integer NOT NULL DEFAULT 0,
    error          text
);

CREATE INDEX sync_runs_started_idx ON sync_runs (started_at DESC);
