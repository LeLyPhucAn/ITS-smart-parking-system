from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parents[2] / '.env', override=True)
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import DateTime, ForeignKey, Integer, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

URL = os.getenv("DATABASE_URL", "postgresql+psycopg://parking_app:change_me_local@localhost:5432/smart_parking")
engine = create_engine(URL, pool_pre_ping=True)
Sessions = sessionmaker(engine, expire_on_commit=False)

class Base(DeclarativeBase): pass
class Slot(Base):
    __tablename__ = "parking_slots"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True)
    zone: Mapped[str] = mapped_column(String(12), default="A")
    kind: Mapped[str] = mapped_column(String(20), default="standard")
    status: Mapped[str] = mapped_column(String(20), default="free")
class Reservation(Base):
    __tablename__ = "reservations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(32))
    plate: Mapped[str] = mapped_column(String(20), index=True)
    vehicle_type: Mapped[str] = mapped_column(String(20), default="car")
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    slot_id: Mapped[int | None] = mapped_column(ForeignKey("parking_slots.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
class ParkingSession(Base):
    __tablename__ = "parking_sessions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    plate: Mapped[str] = mapped_column(String(20))
    slot_id: Mapped[int] = mapped_column(ForeignKey("parking_slots.id"))
    entry_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    exit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    amount: Mapped[int] = mapped_column(Integer, default=0)
class Booking(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=8, max_length=32)
    plate: str = Field(min_length=5, max_length=20)
    vehicle_type: str = Field(pattern="^(motorbike|car|ev|accessible)$")
    start_at: datetime
    end_at: datetime
    @model_validator(mode="after")
    def valid_window(self):
        if self.end_at <= self.start_at: raise ValueError("Giờ kết thúc phải sau giờ bắt đầu")
        return self
def db_session():
    with Sessions() as db: yield db
def seed(db):
    if not db.scalar(select(Slot.id).limit(1)):
        for i in range(1,25):
            db.add(Slot(code=f"A-{i:02}", zone="A", kind="accessible" if i<3 else ("ev" if i in (7,8,15,16) else "standard")))
        for i in range(1,13): db.add(Slot(code=f"B-{i:02}", zone="B", kind="ev" if i in (3,4) else "standard"))
    if not db.scalar(select(Reservation.id).limit(1)):
        start=datetime.now(timezone.utc)+timedelta(minutes=30)
        for i,name in enumerate(["Nguyễn Minh Anh","Trần Quốc Bảo","Lê Thu Hà","Phạm Gia Huy","Vũ Khánh Linh","Đỗ Hoàng Nam"]):
            db.add(Reservation(customer_name=name, phone=f"09000000{i+1}", plate=f"30A-{12345+i:05}", vehicle_type="ev" if i==1 else "car", start_at=start+timedelta(minutes=i*15), end_at=start+timedelta(hours=3,minutes=i*15)))
    db.commit()
def slot_out(s,db):
    now=datetime.now(timezone.utc)
    active=db.scalar(select(Reservation.id).where(Reservation.slot_id==s.id,Reservation.status=="assigned",Reservation.start_at<=now,Reservation.end_at>now).limit(1))
    return {"id":s.id,"code":s.code,"zone":s.zone,"kind":s.kind,"status":"occupied" if s.status=="occupied" else ("reserved" if active else "free")}
def booking_out(r,db):
    s=db.get(Slot,r.slot_id) if r.slot_id else None
    return {"id":r.id,"customer_name":r.customer_name,"phone":r.phone,"plate":r.plate,"vehicle_type":r.vehicle_type,"start_at":r.start_at.isoformat(),"end_at":r.end_at.isoformat(),"status":r.status,"slot_code":s.code if s else None}
@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(engine)
    with Sessions() as db: seed(db)
    yield
app=FastAPI(title="ITS Smart Parking API",version="1.0",lifespan=lifespan)
app.add_middleware(CORSMiddleware,allow_origins=["http://localhost:5173","http://127.0.0.1:5173"],allow_methods=["*"],allow_headers=["*"])
@app.get("/api/v1/health")
def health(): return {"status":"ok"}
@app.get("/api/v1/dashboard")
def dashboard(db:Session=Depends(db_session)):
    slots=db.scalars(select(Slot).order_by(Slot.zone,Slot.code)).all()
    rows=db.scalars(select(Reservation).order_by(Reservation.created_at.desc()).limit(100)).all()
    sessions=db.scalars(select(ParkingSession).order_by(ParkingSession.entry_at.desc()).limit(8)).all()
    mapped=[slot_out(s,db) for s in slots]
    return {"summary":{"total_slots":len(mapped),"free_slots":sum(x["status"]=="free" for x in mapped),"occupied_slots":sum(x["status"]=="occupied" for x in mapped),"reserved_slots":sum(x["status"]=="reserved" for x in mapped),"pending_requests":sum(x.status=="pending" for x in rows),"today_revenue":sum(x.amount for x in sessions if x.exit_at and x.exit_at.date()==datetime.now().date())},"slots":mapped,"reservations":[booking_out(x,db) for x in rows],"sessions":[{"id":x.id,"plate":x.plate,"slot_code":db.get(Slot,x.slot_id).code,"entry_at":x.entry_at.isoformat(),"exit_at":x.exit_at.isoformat() if x.exit_at else None,"amount":x.amount} for x in sessions]}
@app.post("/api/v1/reservations",status_code=201)
def reserve(p:Booking,db:Session=Depends(db_session)):
    d=p.model_dump(); d["plate"]=d["plate"].upper().replace(" ","")
    r=Reservation(**d); db.add(r); db.commit(); db.refresh(r); return booking_out(r,db)
@app.post("/api/v1/reservations/batch",status_code=201)
def reserve_batch(payload:list[Booking],db:Session=Depends(db_session)):
    if not payload or len(payload)>200: raise HTTPException(400,"Batch cần từ 1 đến 200 đăng ký")
    rows=[]
    for p in payload:
        d=p.model_dump(); d["plate"]=d["plate"].upper().replace(" ","")
        rows.append(Reservation(**d))
    db.add_all(rows); db.commit()
    for row in rows: db.refresh(row)
    return {"created":len(rows),"message":f"Đã tạo {len(rows)} lượt đăng ký mô phỏng"}
@app.post("/api/v1/allocations/run")
def allocate(db:Session=Depends(db_session)):
    pending=db.scalars(select(Reservation).where(Reservation.status=="pending").order_by(Reservation.start_at,Reservation.created_at,Reservation.id)).all()
    slots=db.scalars(select(Slot).order_by(Slot.zone,Slot.code)).all()
    assigned=db.scalars(select(Reservation).where(Reservation.status=="assigned")).all()
    ok=wait=0
    for r in pending:
        for s in slots:
            if s.status=="occupied" or (r.vehicle_type=="accessible" and s.kind!="accessible"): continue
            if r.vehicle_type not in ("accessible","ev") and s.kind!="standard": continue
            if r.vehicle_type=="ev" and s.kind not in ("ev","standard"): continue
            overlap=any(x.slot_id==s.id and r.start_at<x.end_at and r.end_at>x.start_at for x in assigned)
            if not overlap:
                r.slot_id=s.id; r.status="assigned"; assigned.append(r); ok+=1; break
        else: r.status="waitlisted"; wait+=1
    db.commit(); return {"assigned":ok,"waitlisted":wait,"message":f"Đã xếp {ok} lượt; {wait} lượt vào danh sách chờ"}
@app.post("/api/v1/sessions/check-in/{rid}")
def check_in(rid:int,db:Session=Depends(db_session)):
    r=db.get(Reservation,rid)
    if not r or r.status!="assigned" or not r.slot_id: raise HTTPException(409,"Lượt xe chưa được xếp chỗ")
    s=db.get(Slot,r.slot_id); s.status="occupied"; r.status="checked_in"
    row=ParkingSession(plate=r.plate,slot_id=s.id); db.add(row); db.commit(); db.refresh(row)
    return {"id":row.id,"message":f"Đã nhận xe {r.plate} tại {s.code}"}
@app.post("/api/v1/sessions/{sid}/check-out")
def check_out(sid:int,db:Session=Depends(db_session)):
    row=db.get(ParkingSession,sid)
    if not row or row.exit_at: raise HTTPException(404,"Không thấy lượt xe đang mở")
    now=datetime.now(timezone.utc); row.exit_at=now
    mins=max(1,int((now-row.entry_at).total_seconds()/60)); row.amount=max(3000,((mins+59)//60)*3000)
    db.get(Slot,row.slot_id).status="free"; db.commit()
    return {"message":f"Đã thanh toán {row.amount:,} VND","amount":row.amount}
@app.post("/api/v1/reservations/{rid}/cancel")
def cancel(rid:int,db:Session=Depends(db_session)):
    r=db.get(Reservation,rid)
    if not r: raise HTTPException(404,"Không tìm thấy lượt đăng ký")
    if r.status=="checked_in": raise HTTPException(409,"Xe đã vào bãi")
    r.status="cancelled"; r.slot_id=None; db.commit(); return {"message":"Đã hủy yêu cầu"}
