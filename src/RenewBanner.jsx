// @ts-nocheck
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { track } from "./analytics";
import { ACCESS_EVENT, accessEndDate, dismissRenewBanner, renewBannerState } from "./renewal";

/** "Your access ends <date>. Renew" for members in their last 30 days. */
const RenewBanner = () => {
  const [state, setState] = useState(() => renewBannerState());

  useEffect(() => {
    const refresh = () => setState(renewBannerState());
    window.addEventListener(ACCESS_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(ACCESS_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  if (!state.due) return null;

  return (
    <div className='renew-banner' role='status'>
      <span className='renew-text'>
        Your access ends {accessEndDate(state.expiresOn)}.{" "}
        <Link to='/pay' className='renew-link' onClick={() => track("renew_banner_click")}>
          Renew
        </Link>
      </span>
      <button
        type='button'
        className='renew-dismiss'
        aria-label='Dismiss renewal reminder'
        onClick={() => {
          dismissRenewBanner();
          track("renew_banner_dismiss");
          setState(renewBannerState());
        }}>
        ×
      </button>
    </div>
  );
};

export default RenewBanner;
