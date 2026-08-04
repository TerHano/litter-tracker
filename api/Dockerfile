FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

# Restore against the project file alone so the layer caches across code edits.
COPY api/LitterTracker.Api.csproj api/
RUN dotnet restore api/LitterTracker.Api.csproj

COPY api/ api/
RUN dotnet publish api/LitterTracker.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app

# Timezone data is required: the stats endpoints validate IANA zone names
# before handing them to Postgres, and the slim runtime image omits tzdata.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/*

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

COPY --from=build /app/publish .

USER $APP_UID
ENTRYPOINT ["dotnet", "LitterTracker.Api.dll"]
