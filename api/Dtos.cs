namespace LitterTracker.Api;

/// <summary>Response shapes. Kept separate from the scaffolded entities so a
/// schema change doesn't silently alter the public API contract.</summary>
public record RobotDto(
    string Id,
    string? Serial,
    string? Name,
    string? Model,
    DateTime? SetupDate,
    string? Timezone,
    DateTime LastSeenAt);

public record RobotStateDto(
    DateTime ObservedAt,
    string? StatusCode,
    string? StatusText,
    bool? IsOnline,
    bool? IsSleeping,
    double? LitterLevel,
    double? LitterLevelCalculated,
    string? LitterLevelState,
    double? WasteDrawerLevel,
    bool? IsWasteDrawerFull,
    int? CycleCount,
    int? CyclesAfterDrawerFull,
    int? CycleCapacity,
    int? ScoopsSavedCount,
    double? PetWeight,
    string? PowerStatus,
    string? Firmware);

public record RobotEventDto(
    DateTime OccurredAt,
    string ActionCode,
    string? ActionText,
    /// <summary>Measurement split out of the action string, e.g. 12.87 for
    /// "Pet Weight Recorded: 12.87 lbs". Null for value-less events.</summary>
    decimal? ActionValue,
    string? ActionUnit);

public record PetDto(
    string Id,
    string? Name,
    string? PetType,
    string? Breed,
    string? Gender,
    DateOnly? Birthday,
    double? Weight,
    double? LastWeightReading);

public record WeightReadingDto(DateTime RecordedAt, double Weight);

/// <summary>One row per day. <paramref name="Day"/> is in the requested
/// timezone, not UTC.</summary>
public record DailyVisitsDto(DateOnly Day, int Visits);

/// <summary>One calendar week's total. <paramref name="IsPartial"/> is true when
/// the bucket covers fewer than 7 days -- the current week, or the first week of
/// collection. Their totals are genuinely lower, and without the flag a partial
/// week reads as a drop in behaviour rather than a drop in coverage.</summary>
public record WeeklyVisitsDto(
    DateOnly WeekStart,
    int Visits,
    int DaysCovered,
    bool IsPartial);

public record SummaryDto(
    string? RobotName,
    string? StatusText,
    bool? IsOnline,
    DateTime? ObservedAt,
    double? LitterLevel,
    double? WasteDrawerLevel,
    int? CyclesAfterDrawerFull,
    int VisitsToday,
    int VisitsYesterday,
    double? SevenDayAverageVisits,
    double? LatestWeight,
    DateTime? LatestWeightAt,
    /// <summary>When the waste drawer was last emptied, inferred from a sharp
    /// drop in its level. Null means no emptying has been observed -- which
    /// early on means "not seen yet", not "never emptied".</summary>
    DateTime? DrawerEmptiedAt,
    /// <summary>Oldest state snapshot held, so the UI can say how far back the
    /// above inference could possibly see.</summary>
    DateTime? StateHistoryFrom,
    /// <summary>Lifetime clean cycles, read off the unit's own odometer -- so
    /// it counts cycles run before this project started collecting.</summary>
    int? CycleCount,
    /// <summary>Whisker's "scoops saved" counter. Tracks cycle count on current
    /// firmware, so it is only worth showing when the two disagree.</summary>
    int? ScoopsSavedCount,
    int CyclesLastSevenDays,
    /// <summary>When the unit was set up, i.e. what the odometer counts from.</summary>
    DateTime? SetupDate);

/// <summary>Where a drawer fill rate was measured. The distinction is the
/// point: a rate from previous fills is a weaker claim than one measured since
/// the last emptying, and the UI must not present them identically.</summary>
public enum FillRateBasis
{
    /// <summary>No usable rate. Every projection field is null.</summary>
    None,
    CurrentCycle,
    PriorCycles,
}

/// <summary>When the waste drawer will need emptying, from the slope of its
/// level against time. Emptying is never reported as an event, so both the
/// cycle boundaries and the rate are inferred from the level history.</summary>
public record DrawerForecastDto(
    double? CurrentLevel,
    DateTime? ObservedAt,
    /// <summary>Null when no emptying has been observed -- the current fill
    /// was already in progress when collection started.</summary>
    DateTime? LastEmptiedAt,
    double? PercentPerDay,
    FillRateBasis Basis,
    /// <summary>Readings behind the current cycle, so the UI can show how
    /// thin the evidence is.</summary>
    int SamplePoints,
    double? SpanHours,
    DateTime? FullAt,
    double? DaysUntilFull,
    /// <summary>One sentence on where the rate came from, or why there isn't
    /// one. Always populated.</summary>
    string Note);

/// <summary>Severity of a health signal. Mirrors the reserved status palette;
/// never reused for series colors, and always rendered with an icon and a
/// word so meaning is never carried by hue alone.</summary>
public enum SignalSeverity
{
    /// <summary>Not enough history to judge. Distinct from Ok -- saying
    /// "normal" on five days of data would be a lie.</summary>
    Unknown,
    Ok,
    Warning,
    Critical,
}

public record HealthSignalDto(
    string Id,
    string Title,
    SignalSeverity Severity,
    string Detail,
    /// <summary>True when this signal needs a baseline it does not yet have.</summary>
    bool AwaitingBaseline,
    DateTime? ObservedAt);

/// <summary>Weight trend against a prior baseline, with the bands that matter
/// clinically. Uses medians, not means: a cat shifting position mid-reading
/// produces outliers that a mean would absorb and a median discards.</summary>
public record WeightTrendDto(
    double? RecentMedian,
    double? BaselineMedian,
    double? PercentChange,
    double? WarnBelow,
    double? CriticalBelow,
    int RecentReadings,
    int BaselineReadings);

public record VisitFrequencyDto(
    double? RecentMeanPerDay,
    double? BaselineMeanPerDay,
    double? PercentChange,
    int RecentDays,
    int BaselineDays);

public record HealthSignalsDto(
    int DaysOfHistory,
    int BaselineRequiredDays,
    bool HasBaseline,
    DateOnly? BaselineReadyOn,
    WeightTrendDto Weight,
    VisitFrequencyDto Frequency,
    IReadOnlyList<HealthSignalDto> Signals);

/// <summary>Ingest health. If <paramref name="IsStale"/> is true the Whisker
/// connection is broken -- almost always a breaking API change upstream.</summary>
public record IngestHealthDto(
    DateTime? LastSuccessfulSyncAt,
    double? SecondsSinceLastSuccess,
    int FailuresLastHour,
    string? LastError,
    bool IsStale);

/// <summary>One toggleable notification, joined with the user's override.
/// The catalog lives in the database (migration 005) rather than here, so the
/// ingester that raises these and the UI that toggles them read one list.</summary>
public record NotificationKindDto(
    string Kind,
    string Label,
    string Description,
    string Severity,
    bool Enabled,
    bool DefaultEnabled);

/// <summary>Master switch, quiet hours, the digest time, and the waste drawer
/// level that triggers the drawer-level alert.</summary>
public record NotificationConfigDto(
    bool Enabled,
    int? QuietHoursStart,
    int? QuietHoursEnd,
    int DigestHour,
    int DrawerAlertPercent);

public record NotificationSettingsDto(
    NotificationConfigDto Config,
    IReadOnlyList<NotificationKindDto> Kinds,
    /// <summary>False when NTFY_TOPIC is unset on the ingester, in which case
    /// every toggle here is inert and the UI should say so.</summary>
    bool DeliveryConfigured);

public record UpdateNotificationSettingsRequest(
    NotificationConfigDto? Config,
    Dictionary<string, bool>? Kinds);

/// <summary>An alert that has fired, for the settings page's history list.</summary>
public record NotificationAlertDto(
    long Id,
    string Kind,
    string Severity,
    string Title,
    string Body,
    DateTime RaisedAt,
    DateTime? NotifiedAt,
    DateTime? ClearedAt,
    string? NotifyError);
