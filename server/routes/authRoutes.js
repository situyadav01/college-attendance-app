const router = require("express").Router();
const { loginSchema, signupSchema, changePasswordSchema } = require("@attendance/shared");
const { validate } = require("../src/core/middleware/validate");
const { signup, login, me, changePassword } = require("../controllers/authController");
const { protect } = require("../middleware/auth");

router.post("/signup", validate({ body: signupSchema }), signup);
router.post("/login", validate({ body: loginSchema }), login);
router.get("/me", protect, me);
router.put("/change-password", protect, validate({ body: changePasswordSchema }), changePassword);

module.exports = router;
