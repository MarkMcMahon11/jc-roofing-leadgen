// Inspection slots offered in the built-in booking picker (used until a licensed scheduler is connected).
export const SLOTS = ["09:00", "10:30", "13:00", "14:30", "16:00"];

/** Days nobody is out inspecting roofs: Christmas, Boxing Day and the two Scottish New Year holidays. "YYYY-MM-DD". */
export const closedDay = (day: string) => ["12-25", "12-26", "01-01", "01-02"].includes(day.slice(5, 10));
