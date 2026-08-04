using System;
using System.Collections.Generic;

namespace LitterTracker.Api.Models;

public partial class PetWeightReading
{
    public long Id { get; set; }

    public string PetId { get; set; } = null!;

    public DateTime RecordedAt { get; set; }

    public double Weight { get; set; }

    public virtual Pet Pet { get; set; } = null!;
}
