# Key Technical Decisions

## 1. Using WebSockets for live updates

I chose WebSockets to send driver location updates to the dispatcher in real time.

Other options included MQTT and Server-Sent Events. WebSockets were a good fit because browsers support them directly and there was no need to set up a separate message broker.

For the current setup of around 50 drivers, keeping WebSockets in the Node.js backend is sufficient. If the application needs to run across multiple backend servers later, it will need a shared messaging layer such as Redis or MQTT.

## 2. Preventing drivers from receiving multiple active orders

I used a partial unique index in PostgreSQL to make sure that a driver can have only one active order at a time.

I considered using application-level locks and database row locks, but enforcing this rule in the database makes it harder for two dispatch requests to assign the same driver at the same time.

The index applies to orders with the status `assigned` or `picked_up`. If a conflicting assignment is attempted, the backend handles the database error and returns an HTTP 409 response.

## 3. Using PostGIS for location queries

I used PostGIS to store driver and order locations as geometry columns with SRID 4326.

I also added GiST indexes to support spatial queries, such as checking zones and finding nearby drivers.

For distance calculations in metres, I cast the geometry values to geography. This avoids treating latitude and longitude differences as direct distance measurements.

## 4. Using OSRM for road routes

The simulator uses OSRM to get road routes instead of moving drivers in straight lines between locations.

I chose the public OSRM service because it was suitable for the assignment without requiring a separate routing server.

Routes are cached in files in the repository. This means that once routes have been fetched, the simulator can reuse them without requesting the same routes again.

The main limitation is that the first route request needs an internet connection, and the public service may apply rate limits.

## 5. Keeping the order lifecycle simple

The order lifecycle uses four main statuses:

- `created`
- `assigned`
- `picked_up`
- `delivered`

Accepting an assignment records a timestamp but does not introduce another order status.

I kept the number of statuses small to make the lifecycle easier to manage. One limitation is that an assigned order can still be waiting for driver acceptance, even though both situations have the same status.

## 6. Supporting manual driver actions

The driver page uses the driver ID in the URL to identify which driver is using it.

From that page, the driver can accept or reject an assignment, update the order status and submit voice notes.

The simulator continues to control the driver's movement along the route. Manual actions change the driver's order activity, not their GPS position.

This keeps the simulator predictable while allowing the driver interface to be tested.

## 7. Running the database on Apple Silicon

The Docker Compose configuration uses the `linux/amd64` platform for the PostGIS database image.

This was chosen because the selected image did not provide an ARM64 build for this setup.

The trade-off is that Docker may need to emulate the AMD64 architecture on Apple Silicon Macs, which can make database startup slower.

## 8. Keeping the implementation within scope

I used raw SQL instead of an ORM so that the database queries, especially the PostGIS queries, remain visible.

There is no login system in the current version. The driver is selected through the URL.

Phase 3 features, including offline queueing, reconnect replay and a larger scale test, were not implemented. The work was focused on the required first two phases within the available assignment time.

## 9. Handling GPS updates and location history

The backend keeps the latest driver positions in memory and broadcasts updates to connected dispatchers.

Location history is written to PostGIS in a batch once per second instead of writing every GPS update separately.

This keeps the live map from having to wait for database writes. The trade-off is that up to one second of location history could be lost if the backend stops unexpectedly.

GPS updates from drivers that are not present in the drivers table are ignored when writing the history.

## 10. Making the simulator repeatable

Each simulated driver has its own seeded random number generator.

The simulator uses the tick number to determine movement, GPS dropouts and location noise. This makes the same scenario repeatable instead of depending on the current time.

Drivers travel between 10 fixed locations in Chandigarh using cached road routes.

The limitation is that the simulator currently uses these fixed locations rather than generating routes to arbitrary places in the city.
