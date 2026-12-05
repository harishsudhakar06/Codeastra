from fastapi import HTTPException, status


class NotFoundError(HTTPException):
    def __init__(self, entity: str = "Resource") -> None:
        super().__init__(status_code=status.HTTP_404_NOT_FOUND, detail=f"{entity} not found.")


class ForbiddenError(HTTPException):
    def __init__(self, detail: str = "You do not have permission to access this resource.") -> None:
        super().__init__(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


class BadRequestError(HTTPException):
    def __init__(self, detail: str = "Invalid request.") -> None:
        super().__init__(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)
