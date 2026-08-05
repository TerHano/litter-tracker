using System;
using System.Collections.Generic;
using LitterTracker.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LitterTracker.Api.Data;

public partial class LitterDbContext : DbContext
{
    public LitterDbContext(DbContextOptions<LitterDbContext> options)
        : base(options)
    {
    }

    public virtual DbSet<Pet> Pets { get; set; }

    public virtual DbSet<PetWeightReading> PetWeightReadings { get; set; }

    public virtual DbSet<Robot> Robots { get; set; }

    public virtual DbSet<RobotEvent> RobotEvents { get; set; }

    public virtual DbSet<RobotState> RobotStates { get; set; }

    public virtual DbSet<SyncRun> SyncRuns { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Pet>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pets_pkey");

            entity.ToTable("pets");

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.AdoptionDate).HasColumnName("adoption_date");
            entity.Property(e => e.Birthday).HasColumnName("birthday");
            entity.Property(e => e.Breed).HasColumnName("breed");
            entity.Property(e => e.Diet).HasColumnName("diet");
            entity.Property(e => e.EnvironmentType).HasColumnName("environment_type");
            entity.Property(e => e.FirstSeenAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("first_seen_at");
            entity.Property(e => e.Gender).HasColumnName("gender");
            entity.Property(e => e.IsActive).HasColumnName("is_active");
            entity.Property(e => e.IsFixed).HasColumnName("is_fixed");
            entity.Property(e => e.LastSeenAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("last_seen_at");
            entity.Property(e => e.LastWeightReading).HasColumnName("last_weight_reading");
            entity.Property(e => e.Name).HasColumnName("name");
            entity.Property(e => e.PetType).HasColumnName("pet_type");
            entity.Property(e => e.Raw)
                .HasColumnType("jsonb")
                .HasColumnName("raw");
            entity.Property(e => e.Weight).HasColumnName("weight");
        });

        modelBuilder.Entity<PetWeightReading>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("pet_weight_readings_pkey");

            entity.ToTable("pet_weight_readings");

            entity.HasIndex(e => new { e.PetId, e.RecordedAt }, "pet_weight_readings_pet_idx").IsDescending(false, true);

            entity.HasIndex(e => new { e.PetId, e.RecordedAt }, "pet_weight_readings_unique").IsUnique();

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.PetId).HasColumnName("pet_id");
            entity.Property(e => e.RecordedAt).HasColumnName("recorded_at");
            entity.Property(e => e.Weight).HasColumnName("weight");

            entity.HasOne(d => d.Pet).WithMany(p => p.PetWeightReadings)
                .HasForeignKey(d => d.PetId)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("pet_weight_readings_pet_id_fkey");
        });

        modelBuilder.Entity<Robot>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("robots_pkey");

            entity.ToTable("robots");

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.FirstSeenAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("first_seen_at");
            entity.Property(e => e.LastSeenAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("last_seen_at");
            entity.Property(e => e.Model).HasColumnName("model");
            entity.Property(e => e.Name).HasColumnName("name");
            entity.Property(e => e.Serial).HasColumnName("serial");
            entity.Property(e => e.SetupDate).HasColumnName("setup_date");
            entity.Property(e => e.Timezone).HasColumnName("timezone");
        });

        modelBuilder.Entity<RobotEvent>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("robot_events_pkey");

            entity.ToTable("robot_events");

            entity.HasIndex(e => new { e.ActionCode, e.OccurredAt }, "robot_events_action_idx").IsDescending(false, true);

            entity.HasIndex(e => new { e.RobotId, e.OccurredAt }, "robot_events_robot_occurred_idx").IsDescending(false, true);

            entity.HasIndex(e => new { e.RobotId, e.OccurredAt, e.ActionCode, e.ActionValue }, "robot_events_unique").IsUnique();

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.ActionCode).HasColumnName("action_code");
            entity.Property(e => e.ActionText).HasColumnName("action_text");
            entity.Property(e => e.ActionUnit).HasColumnName("action_unit");
            entity.Property(e => e.ActionValue).HasColumnName("action_value");
            entity.Property(e => e.OccurredAt).HasColumnName("occurred_at");
            entity.Property(e => e.Raw)
                .HasColumnType("jsonb")
                .HasColumnName("raw");
            entity.Property(e => e.RecordedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("recorded_at");
            entity.Property(e => e.RobotId).HasColumnName("robot_id");

            entity.HasOne(d => d.Robot).WithMany(p => p.RobotEvents)
                .HasForeignKey(d => d.RobotId)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("robot_events_robot_id_fkey");
        });

        modelBuilder.Entity<RobotState>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("robot_states_pkey");

            entity.ToTable("robot_states");

            entity.HasIndex(e => new { e.RobotId, e.ObservedAt }, "robot_states_robot_observed_idx").IsDescending(false, true);

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.CycleCapacity).HasColumnName("cycle_capacity");
            entity.Property(e => e.CycleCount).HasColumnName("cycle_count");
            entity.Property(e => e.CyclesAfterDrawerFull).HasColumnName("cycles_after_drawer_full");
            entity.Property(e => e.Firmware).HasColumnName("firmware");
            entity.Property(e => e.GlobeMotorFaultStatus).HasColumnName("globe_motor_fault_status");
            entity.Property(e => e.HopperStatus).HasColumnName("hopper_status");
            entity.Property(e => e.IsHopperRemoved).HasColumnName("is_hopper_removed");
            entity.Property(e => e.IsOnline).HasColumnName("is_online");
            entity.Property(e => e.IsSleeping).HasColumnName("is_sleeping");
            entity.Property(e => e.IsWasteDrawerFull).HasColumnName("is_waste_drawer_full");
            entity.Property(e => e.LitterLevel).HasColumnName("litter_level");
            entity.Property(e => e.LitterLevelCalculated).HasColumnName("litter_level_calculated");
            entity.Property(e => e.LitterLevelState).HasColumnName("litter_level_state");
            entity.Property(e => e.ObservedAt).HasColumnName("observed_at");
            entity.Property(e => e.PetWeight).HasColumnName("pet_weight");
            entity.Property(e => e.PowerStatus).HasColumnName("power_status");
            entity.Property(e => e.Raw)
                .HasColumnType("jsonb")
                .HasColumnName("raw");
            entity.Property(e => e.RecordedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("recorded_at");
            entity.Property(e => e.RobotId).HasColumnName("robot_id");
            entity.Property(e => e.ScoopsSavedCount).HasColumnName("scoops_saved_count");
            entity.Property(e => e.StateHash).HasColumnName("state_hash");
            entity.Property(e => e.StatusCode).HasColumnName("status_code");
            entity.Property(e => e.StatusText).HasColumnName("status_text");
            entity.Property(e => e.UnitLastSeen).HasColumnName("unit_last_seen");
            entity.Property(e => e.UsbFaultStatus).HasColumnName("usb_fault_status");
            entity.Property(e => e.WasteDrawerLevel).HasColumnName("waste_drawer_level");
            entity.Property(e => e.WifiModeStatus).HasColumnName("wifi_mode_status");

            entity.HasOne(d => d.Robot).WithMany(p => p.RobotStates)
                .HasForeignKey(d => d.RobotId)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("robot_states_robot_id_fkey");
        });

        modelBuilder.Entity<SyncRun>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("sync_runs_pkey");

            entity.ToTable("sync_runs");

            entity.HasIndex(e => e.StartedAt, "sync_runs_started_idx").IsDescending();

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.Error).HasColumnName("error");
            entity.Property(e => e.EventsWritten)
                .HasDefaultValue(0)
                .HasColumnName("events_written");
            entity.Property(e => e.FinishedAt).HasColumnName("finished_at");
            entity.Property(e => e.Mode).HasColumnName("mode");
            entity.Property(e => e.StartedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("started_at");
            entity.Property(e => e.StatesWritten)
                .HasDefaultValue(0)
                .HasColumnName("states_written");
            entity.Property(e => e.WeightsWritten)
                .HasDefaultValue(0)
                .HasColumnName("weights_written");
        });

        OnModelCreatingPartial(modelBuilder);
    }

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder);
}
