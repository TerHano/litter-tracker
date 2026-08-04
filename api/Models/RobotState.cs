using System;
using System.Collections.Generic;

namespace LitterTracker.Api.Models;

public partial class RobotState
{
    public long Id { get; set; }

    public string RobotId { get; set; } = null!;

    public DateTime ObservedAt { get; set; }

    public string? StatusCode { get; set; }

    public string? StatusText { get; set; }

    public bool? IsOnline { get; set; }

    public bool? IsSleeping { get; set; }

    public double? LitterLevel { get; set; }

    public double? LitterLevelCalculated { get; set; }

    public string? LitterLevelState { get; set; }

    public double? WasteDrawerLevel { get; set; }

    public bool? IsWasteDrawerFull { get; set; }

    public int? CycleCount { get; set; }

    public int? CyclesAfterDrawerFull { get; set; }

    public int? CycleCapacity { get; set; }

    public int? ScoopsSavedCount { get; set; }

    public double? PetWeight { get; set; }

    public string? PowerStatus { get; set; }

    public string? Firmware { get; set; }

    public string? HopperStatus { get; set; }

    public bool? IsHopperRemoved { get; set; }

    public string? GlobeMotorFaultStatus { get; set; }

    public string? UsbFaultStatus { get; set; }

    public string? WifiModeStatus { get; set; }

    public string StateHash { get; set; } = null!;

    public string Raw { get; set; } = null!;

    public DateTime RecordedAt { get; set; }

    public DateTime? UnitLastSeen { get; set; }

    public virtual Robot Robot { get; set; } = null!;
}
