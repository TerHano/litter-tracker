using System;
using System.Collections.Generic;

namespace LitterTracker.Api.Models;

public partial class RobotEvent
{
    public long Id { get; set; }

    public string RobotId { get; set; } = null!;

    public DateTime OccurredAt { get; set; }

    public string ActionCode { get; set; } = null!;

    public string? ActionText { get; set; }

    public string? Raw { get; set; }

    public DateTime RecordedAt { get; set; }

    public decimal? ActionValue { get; set; }

    public string? ActionUnit { get; set; }

    public virtual Robot Robot { get; set; } = null!;
}
