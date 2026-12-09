import PropTypes from "prop-types";
import { Loader2 } from "lucide-react";

// The spinner inside a busy control. Decorative: the control itself carries
// aria-busy, so assistive technology hears "busy" once, not a second status.
export default function Spinner({ size = 14 }) {
  return <Loader2 data-spinner aria-hidden="true" size={size} className="motion-safe:animate-spin" />;
}

Spinner.propTypes = { size: PropTypes.number };
