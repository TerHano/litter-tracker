using System;
using System.Collections.Generic;

namespace LitterTracker.Api.Models;

public partial class Pet
{
    public string Id { get; set; } = null!;

    public string? Name { get; set; }

    public string? PetType { get; set; }

    public string? Breed { get; set; }

    public string? Gender { get; set; }

    public DateOnly? Birthday { get; set; }

    public DateOnly? AdoptionDate { get; set; }

    public bool? IsFixed { get; set; }

    public bool? IsActive { get; set; }

    public string? EnvironmentType { get; set; }

    public string? Diet { get; set; }

    public double? Weight { get; set; }

    public double? LastWeightReading { get; set; }

    public string Raw { get; set; } = null!;

    public DateTime FirstSeenAt { get; set; }

    public DateTime LastSeenAt { get; set; }

    public virtual ICollection<PetWeightReading> PetWeightReadings { get; set; } = new List<PetWeightReading>();
}
