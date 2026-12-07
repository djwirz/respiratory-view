import logging

import uvicorn

from respiratory_view_summary import telemetry
from respiratory_view_summary.app import create_app

if __name__ == "__main__":
    telemetry.configure_logging()
    telemetry.setup()
    logging.getLogger("respiratory_view_summary").info("summary service starting")
    # log_config=None: uvicorn's loggers use ours, so every line is JSON.
    uvicorn.run(create_app(), host="0.0.0.0", port=8000, log_config=None)
