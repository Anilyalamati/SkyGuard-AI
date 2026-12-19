"""Approximate city centres and illustrative local network baselines."""

# Latitude, longitude, temperature, pressure and relative humidity.
CITIES = {
    "Hyderabad": (17.44, 78.37, 29, 1008, 65),
    "Ahmedabad": (23.02, 72.57, 33, 1009, 41),
    "Bengaluru": (12.97, 77.59, 25, 1007, 69),
    "Bhopal": (23.26, 77.41, 28, 1011, 51),
    "Bhubaneswar": (20.30, 85.82, 31, 1006, 75),
    "Chandigarh": (30.73, 76.78, 24, 1014, 53),
    "Chennai": (13.08, 80.27, 32, 1009, 77),
    "Delhi": (28.61, 77.21, 26, 1013, 47),
    "Guwahati": (26.14, 91.74, 26, 1009, 82),
    "Jaipur": (26.91, 75.79, 31, 1012, 36),
    "Kochi": (9.93, 76.27, 30, 1007, 84),
    "Kolkata": (22.57, 88.36, 29, 1008, 76),
    "Lucknow": (26.85, 80.95, 27, 1010, 58),
    "Mumbai": (19.08, 72.88, 30, 1010, 79),
    "Nagpur": (21.15, 79.09, 32, 1006, 49),
    "Patna": (25.59, 85.14, 28, 1012, 68),
    "Pune": (18.52, 73.86, 27, 1009, 58),
    "Srinagar": (34.08, 74.80, 14, 1015, 63),
    "Vijayawada": (16.51, 80.65, 33, 1005, 67),
    "Visakhapatnam": (17.69, 83.22, 30, 1008, 80),
}


def network(city, stations):
    if city == "Hyderabad":
        return stations
    lat, lng, *_ = CITIES[city]
    sectors = ("North", "West", "East", "Central", "South")
    return [
        (sid, f"{city} {sector}", round(lat + y - 17.44, 4), round(lng + x - 78.37, 4))
        for (sid, _, y, x), sector in zip(stations, sectors)
    ]
