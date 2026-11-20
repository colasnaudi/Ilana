class PipelineError(RuntimeError):
    """Erreur métier, avec un code stable et un message lisible par l'utilisateur."""

    code = "pipeline_error"

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class ParcelTooLargeError(PipelineError):
    code = "parcel_too_large"


class NoLidarCoverageError(PipelineError):
    code = "no_lidar_coverage"


class NoGroundPointsError(PipelineError):
    code = "no_ground_points"
