using System;
using System.Collections.Generic;

namespace LitterTracker.Api.Models;

public partial class Robot
{
    public string Id { get; set; } = null!;

    public string? Serial { get; set; }

    public string? Name { get; set; }

    public string? Model { get; set; }

    public DateTime? SetupDate { get; set; }

    public string? Timezone { get; set; }

    public DateTime FirstSeenAt { get; set; }

    public DateTime LastSeenAt { get; set; }

    public virtual ICollection<RobotEvent> RobotEvents { get; set; } = new List<RobotEvent>();

    public virtual ICollection<RobotState> RobotStates { get; set; } = new List<RobotState>();
}
