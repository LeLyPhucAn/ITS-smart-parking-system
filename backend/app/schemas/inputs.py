from datetime import datetime
from pydantic import BaseModel, Field, model_validator

class Booking(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=8, max_length=32)
    plate: str = Field(min_length=5, max_length=20)
    vehicle_type: str = Field(pattern="^(motorbike|car|ev|accessible)$")
    start_at: datetime
    end_at: datetime

    @model_validator(mode="after")
    def valid_window(self):
        if self.end_at <= self.start_at:
            raise ValueError("Giờ kết thúc phải sau giờ bắt đầu")
        return self

class LoginInput(BaseModel):
    email: str
    password: str
    portal: str | None = Field(default=None, pattern="^(user|admin)$")

class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=160)
    phone: str = Field(min_length=8, max_length=32)
    password: str = Field(min_length=6, max_length=100)

class ForgotPasswordInput(BaseModel):
    email: str = Field(min_length=5, max_length=160)

class ResetPasswordInput(BaseModel):
    email: str = Field(min_length=5, max_length=160)
    code: str = Field(min_length=6, max_length=12)
    new_password: str = Field(min_length=6, max_length=100)

class SlotInput(BaseModel):
    code: str = Field(min_length=2, max_length=16)
    zone: str = Field(min_length=1, max_length=12)
    kind: str = Field(pattern="^(standard|ev|accessible)$")
