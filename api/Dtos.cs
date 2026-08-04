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
    string? ActionText);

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
    DateTime? LatestWeightAt);

/// <summary>Ingest health. If <paramref name="IsStale"/> is true the Whisker
/// connection is broken -- almost always a breaking API change upstream.</summary>
public record IngestHealthDto(
    DateTime? LastSuccessfulSyncAt,
    double? SecondsSinceLastSuccess,
    int FailuresLastHour,
    string? LastError,
    bool IsStale);
