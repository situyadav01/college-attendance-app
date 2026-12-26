// Edit these lists to match your college
export const BRANCHES = ["ECE", "CSE", "ME", "CE", "EE"];
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];
export const MIN_ATTENDANCE = 75;

export const errMsg = (e) => e?.response?.data?.message || e?.message || "Something went wrong";

// local date (not UTC) as YYYY-MM-DD
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const todayName = () => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()];
