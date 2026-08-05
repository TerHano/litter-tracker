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
    DateTime? StateHistoryFrom);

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
