import React from "react";

const Line = ({ label, value, className = "" }) => (
  <p className={`register-label__line ${className}`}>
    <span>{label}</span>
    <span className="register-label__value">{(value || "").trim()}</span>
  </p>
);

/**
 * A hardbound project book with a paper label pasted on its cover. The
 * student's answers appear on it in pen as they type, and the project line
 * stays blank until they have an idea. Decorative (it repeats the form's own
 * values), so hidden from assistive technology.
 */
const RegisterLabel = ({ name, university, year }) => (
  <div aria-hidden="true" className="hardcover">
    <div className="register-label">
      <div className="register-label__frame">
        <p className="register-label__heading">Final year project file</p>
        <Line label="Project" className="register-label__line--title" />
        <Line label="Name" value={name} />
        <Line label="Year" value={year} />
        <Line label="College" value={university} />
      </div>
    </div>
  </div>
);

export default RegisterLabel;
