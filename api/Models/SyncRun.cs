using System;
using System.Collections.Generic;

namespace LitterTracker.Api.Models;

public partial class SyncRun
{
    public long Id { get; set; }

    public string Mode { get; set; } = null!;

    public DateTime StartedAt { get; set; }

    public DateTime? FinishedAt { get; set; }

    public int EventsWritten { get; set; }

    public int StatesWritten { get; set; }

    public int WeightsWritten { get; set; }

    public string? Error { get; set; }
}
