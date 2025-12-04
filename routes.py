

#--------------- MODULE ---------------#
from flask import render_template, redirect, request, flash, send_file, session, Response
from app import app, bcrypt, db, mail, Message, SESSION
from model import User, Child, admin_required, super_admin_requred, Backup, Role, AuditLog
from flask_login import login_user, logout_user, login_required, current_user
from io import BytesIO
import xlsxwriter
import pandas as pd
from sqlalchemy import exc, func, or_, text, event, cast, String
from to_xl import border, format
import openpyxl
from datetime import date, datetime, timedelta
from dateutil.relativedelta import relativedelta
from flask_wtf import FlaskForm
from random import randint
import matplotlib.pyplot as plt
import matplotlib
from math import ceil
#------------- END MODULE -------------#

#-------------- FUNCTION --------------#
def date_subtract(date, subtract):
    # Mengurangi  menggunakan relativedelta
    tanggal_baru = date - relativedelta(years=subtract)
    
    return tanggal_baru

def python_date(date):
    if date == '' or date == None:
        return datetime.now()
    return datetime.strptime(date, '%Y-%m-%d')

def send_verification_email(email, otp):
    msg = Message('Email Veification', recipients=[email])
    msg.body = f'Your OTP for email verification is: {otp}'
    mail.send(msg)
    
def generate_otp():
    otp = ''.join([str(randint(0, 9)) for _ in range(6)])
    return int(otp)

def role_name():
    return current_user.role.name

def local_access():
    def all_access():
        access = ('KELURAHAN', 'SUPERADMIN',)
        if role_name() in access:
            return True
        else:
            return False
    
    if all_access():
        return False
    
    elif role_name() == 'USER':
        return -1

    else:
        return current_user.role.value

def convert_to_plain(value):
    try:
        # Convert numeric values to plain numbers
        return f"{float(value):.0f}"
    except (ValueError, TypeError):
        # Replace non-numeric values with '-'
        return '-'

#------------ Handle Error ------------#
@app.errorhandler(exc.SQLAlchemyError)
def handle_db_exceptions(error):
    #log the error:
    app.logger.error(error)
    db.session.rollback()
    
    return f'{error}'

#------------ ROUTE FOR WEB -----------#
@app.route('/')
def index():
    return redirect('/home')

@app.route('/home')
def home():
    return render_template('home.html', user=current_user)

#----------------------------------- LOGOUT AFTER NO ACTIVITY -----------------------------------#
@app.before_request
def before_request():
    session.permanent = True
    session.modified = True
    
    now = datetime.now()
    last_activity = session.get('last_activity', now)
    
    if (now - last_activity).total_seconds() > app.permanent_session_lifetime.total_seconds():
        # If the time difference is greater than the session lifetime, log the user out
        session.clear()  # Clear the session data
        logout_user()
        return redirect('/login')  # Redirect to login or another page
    
    session['last_activity'] = now  # Update the last activity time

#------------------------------------- USER LOGIN MANAGEMENT -------------------------------------#
@app.route('/login', methods=['POST'])
def login():
    username = request.form.get('username')
    password = request.form.get('password')
    
    user = User.query.filter(User.username == username).first()
    
    
    if not user:
        flash('Username not Found', 'danger')
        return redirect('/home')
    
    if user and bcrypt.check_password_hash(user.password, password):
        login_user(user)
        session['role'] = user.role.name
        session['username'] = username
        print(session['role'])
        return redirect('/home')
    else:
        flash('Password Wrong', 'danger')
        
    return redirect('/home')

@app.route('/register', methods=['POST'])
def register():
    return 'None'
    username = request.form.get('username')
    password = request.form.get('password')
    email = request.form.get('email')
    
    if User.query.filter_by(email=email).first():
        flash('Email Sudah Terdaftar')
        return redirect('/home')
    
    if User.query.filter_by(username=username).first():
        flash('Username Sudah Digunakan')
        return redirect('/home')
    
    # Remember registeration detail in session and generate otp
    session['username'] = username
    session['email'] = email
    session['password'] = bcrypt.generate_password_hash(password).decode('utf-8')
    session['otp'] = generate_otp()
    
    send_verification_email(email, otp=session['otp'])
    
    return redirect('/verify-email')

@app.route('/verify-email', methods=['GET', 'POST'])
def verify_email():
    if request.method == 'POST':
        otp = int(request.form.get('otp'))
        
        # Create Account When otp is valid
        if otp == session.get('otp'):
            username = session.get('username')
            password = session.get('password')
            email = session.get('email')
            
            upload = User(username=username, password=password, email=email)
            db.session.add(upload)
            db.session.commit() # Add User to Database
            
            # Login the User and reset session
            user = User.query.filter(User.username == username).first()
            login_user(user)
            session.pop('otp', None)
            session.pop('username', None)
            session.pop('password', None)
            session.pop('email', None)
            return redirect('/home')
        
        else:
            flash('Invalid OTP. Please Try Again.', 'danger')
            
    return render_template('/verify-email.html', email=session.get('email'))

@app.route('/logout')
@login_required
def logout():
    logout_user()
    session.clear()
    return redirect('/home')

@app.route('/forgot-password/', methods=['GET', 'POST'])
def fotgot_password():
    return render_template('forgot-password.html')

@app.route('/forgot-password/otp', methods=['POST'])
def forgot_password_otp():
    email = session['email'] = request.form.get('email')
    user_to_edit = User.query.filter_by(email=email).first()
    
    if not user_to_edit:
        flash('Account Didn\'t exist', 'danger')
        return redirect('/forgot-password')

    if user_to_edit:        # If account Exist, generate OTP
        otp = session['otp'] = generate_otp()
        send_verification_email(email, otp)
        
    
    return render_template('forgot-password-otp.html', email=email)

@app.route('/forgot-password/verification', methods=['POST'])
def forgot_password_veification_otp():
    new_password = request.form.get('new_password')
    check_password = request.form.get('check_password')
    email = session.get('email')
    
    if new_password != check_password:
        flash('Password Doesn\t match', 'danger')
        return render_template('forgot-password-otp.html', email=email)
    
    # Validate OTP
    if session.get('otp') != int(request.form.get('otp')):
        flash('OTP doesn\'t match', 'danger')
        return render_template('forgot-password-otp.html', email=email)
        
    else:
        email = session.get('email')
        user_to_edit = User.query.filter_by(email=email).first()
        user_to_edit.password = bcrypt.generate_password_hash(new_password).decode('utf-8')
        
        db.session.commit()
        
        login_user(user_to_edit)
        session.pop('user_to_edit', None)
        session.pop('otp', None)
        session.pop('email', None)
        
        return redirect('/home')

#------------------------------------------- DATA ANAK -------------------------------------------#
@app.route('/data-anak')
@login_required
def data_anak():
    page = request.args.get('page', 1, type=int)  # Default page = 1
    limit = request.args.get('limit', 10, type=int)  # Default limit = 10
    search = request.args.get('search', '', type=str)
    order = request.args.get('order', None, type=str)
    
    # Calculate offset
    offset = (page - 1) * limit
    
    access = local_access()
    
    headings = ('No', 'Orangtua', 'Nama Anak', 'Jenis Kelamin', 'Tanggal Lahir', 'RT', 'RW', 'Action', '',)
    
    # Collect all Child Data
    data = Child.query
    
    if access:   # Filter local data if not ADMIN or SUPERADMIN
        data = data.filter_by(rw=access)
        
    # Dynamically construct search filters
    search_filters = [
        cast(column, String).ilike(f"%{search}%") for column in Child.__table__.columns
    ]
    
    if search: # Filter data by keyword if keyword exist
        data = data.filter(or_(*search_filters))
    
    # Ordering Data
    match order:
        case 'orangtua': data = data.order_by(Child.parrent)
        case 'anak': data = data.order_by(Child.name)
        case 'jeniskelamin': data = data.order_by(Child.gender)
        case 'tanggallahir': data = data.order_by(Child.date_of_birth)
        case 'rt': data = data.order_by(Child.rt)
        case 'rw': data = data.order_by(Child.rw)
        case _: data = data.order_by(Child.id)
    
    total_count = data.count()
    total_pages = ceil(total_count / limit)
    
    data = data.offset(offset).limit(limit)
    data_age = data.with_entities(
        func.extract('year', func.age(Child.date_of_birth)).label('umur')
    ).all()
    data = data.all()
    
    age_list = [int(row.umur) for row in data_age]

    return render_template('data-anak.html',
                           headings=headings,
                           data=data,
                           current_user=current_user,
                           age_list=age_list,
                           access=access,
                           total_pages=total_pages,
                           current_page=page,
                           limit=limit,
                           search=search,
                           order=order)
 
@app.route('/data-anak/add', methods=['POST'])
@login_required
def data_anak_add():
    name = request.form.get('name')
    nik = request.form.get('nik')
    parrent = request.form.get('parrent')
    date_of_birth = request.form.get('dob')
    gender = request.form.get('gender')
    address = request.form.get('address')
    rt = request.form.get('rt')
    rw = request.form.get('rw')
    akte = request.form.get('akte')
    ktp = request.form.get('ktp')
    kia = request.form.get('kia')
    
    upload = Child(name=name, nik=nik, parrent=parrent, date_of_birth=date_of_birth, gender=gender, address=address, rt=rt, rw=rw, akte=akte, ktp=ktp, kia=kia)
    db.session.add(upload)
    db.session.commit()

    return redirect('/data-anak')

@app.route('/template-data-anak')
@login_required
def template_data_anak():
    output = BytesIO()
    wb = xlsxwriter.Workbook(output)
    ws = wb.add_worksheet()
    
    # Create Header
    header = ('No', 'Nama Orang Tua', 'Nama Anak', 'NIK','Jenis Kelamin', 'Tanggal Lahir', 'Alamat', 'RT', 'RW',)
    ws.write_row('A1', header, format(wb))
    ws.conditional_format('A2:I11', {'type':'cell', 'criteria': '>=', 'value': 0, 'format':border(wb)})

    wb.close()
    output.seek(0)
    
    return send_file(output, as_attachment=True, download_name='Template Import Data Anak.xlsx', mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

@app.route('/export-data-anak', methods=['POST'])
@login_required
def export_data_anak():
    access = local_access() # Check user access
    
    # Read and Configure file to Dataframe
    file = request.files.get('file')
    excel_file = pd.read_excel(file)
    columns = ('parrent', 'name', 'nik', 'gender', 'dob', 'address', 'rt', 'rw',)
    excel_file = excel_file.iloc[:, 1:9]
    excel_file = excel_file.set_axis(columns, axis=1)
    excel_file['dob'] = pd.to_datetime(excel_file['dob'])
    excel_file['dob'] = excel_file['dob'].dt.strftime('%Y-%m-%d')
    excel_file['nik'] = excel_file['nik'].apply(convert_to_plain)
    # Iterate dataframe and add to DB
    for index, row in excel_file.iterrows():
        export = Child(parrent=row['parrent'], name=row['name'], nik=row['nik'], gender=row['gender'],
                       address=row['address'], date_of_birth=row['dob'], rt=row['rt'],
                       rw = access if access else row['rw']) # give local value to rw when export using local account
        
        db.session.add(export)
        
    db.session.commit()

    return redirect('/data-anak')

@app.route('/delete/anak/<id>')
@login_required
def delete_anak(id):
    col_delete = Child.query.get_or_404(id)
    
    db.session.delete(col_delete)
    db.session.commit()
    
    return redirect('/data-anak')

@app.route('/edit/anak/<id>', methods=['POST'])
@login_required
def edit_anak(id):
    col_edit = Child.query.get_or_404(id)

    if request.method == 'POST':
        col_edit.name = request.form.get('name')
        col_edit.nik = request.form.get('nik')
        col_edit.gender = request.form.get('gender')
        col_edit.date_of_birth = request.form.get('date_of_birth')
        col_edit.parrent = request.form.get('parrent')
        col_edit.address = request.form.get('address')
        col_edit.rt = request.form.get('rt')
        col_edit.rw = request.form.get('rw')
        col_edit.akte = request.form.get('akte')
        col_edit.ktp = request.form.get('ktp')
        col_edit.kia = request.form.get('kia')
        
        db.session.commit()
        return redirect('/data-anak')
    
    return redirect('/data-anak')

@app.route('/detail/anak/<id>')
@login_required
def detail_anak(id):
    anak = Child.query.get_or_404(id)
    headings = ('Nama', 'Jenis Kelamin', 'Tanggal Lahir', 'Alamat', 'RT', 'RW', 'Akte', 'KIA', 'KTP',)
    
    return render_template('detail-anak.html', headings=headings, anak=anak)

#--------------------------------- REKAP DATA BERDASARKAN USIA ---------------------------------#
@app.route('/kelompok-usia', methods=['POST', 'GET'])
@login_required
def kelompok_usia():
    list_role = [i for i in Role._member_map_]
    list_rw = [item for item in list_role if 'RW' in item]

    session['selected_rw'] = request.form.get('rw')
    
    headings = ('0 - 2 tahun', '3 - 6 tahun','7 - 10 tahun','11 - 18 tahun','19 - 24 tahun',)

    session['selected_date'] = request.form.get('selected_date') if session.get('selected_date') else datetime.now().strftime("%Y-%m-%d")
    access = local_access()
    
    if session.get('selected_rw') != '' and session.get('selected_rw') != None:
        access = session.get('selected_rw')[2:]
    
    group_count = {}
    name_in_interval = []
    interval = ((0,2), (3, 6), (7, 10), (11, 18), (19,24))
    date = python_date(session.get('selected_date', datetime.now().strftime("%Y-%m-%d")))
    data = SESSION.query(
        Child.name,
        Child.date_of_birth,
        Child.rw,
        func.extract('year', func.age(date, Child.date_of_birth)).label('age') 
    ).filter(
        Child.date_of_birth <= date
    ).order_by(Child.name)
    
    if access:
        data = data.filter(Child.rw == access)
    for a, b in interval:
        temp_data = data.filter(
            func.extract('year', func.age(Child.date_of_birth)).label('age').between(a, b)
        )
        group_count[f'{a}-{b}'] = [temp_data.filter(Child.gender == "P").count(),
                                    temp_data.filter(Child.gender == "L").count()]
        
        name_in_interval.append(temp_data.all())
    
    total_sum = [sum(i) for i in group_count.values()]
            
    return render_template('kelompok-usia.html', selected_date = session.get('selected_date'), headings=headings, group_count=group_count, total_sum=total_sum, name_in_interval=name_in_interval, list_rw=list_rw, selected_rw=session.get('selected_rw'), role = current_user.role.name)

@app.route('/data-kb', methods=['POST', 'GET'])
@login_required
def data_kb():
    list_role = [i for i in Role._member_map_]
    list_rw = [item for item in list_role if 'RW' in item]

    session['selected_rw'] = request.form.get('rw')
    
    headings = ('0 - 4 tahun', '5 - 9 tahun','10 - 14 tahun','15 - 19 tahun','20 - 24 tahun',)

    session['selected_date'] = request.form.get('selected_date') if session.get('selected_date') else datetime.now().strftime("%Y-%m-%d")
    access = local_access()
    
    if session.get('selected_rw') != '' and session.get('selected_rw') != None:
        access = session.get('selected_rw')[2:]
    
    group_count = {}
    name_in_interval = []
    interval = ((0,4), (5, 9), (10, 14), (15, 19), (20,24))
    date = python_date(session.get('selected_date', datetime.now().strftime("%Y-%m-%d")))
    data = SESSION.query(
        Child.name,
        Child.date_of_birth,
        Child.rw,
        func.extract('year', func.age(date, Child.date_of_birth)).label('age') 
    ).filter(
        Child.date_of_birth <= date
    ).order_by(Child.name)
    
    if access:
        data = data.filter(Child.rw == access)
    for a, b in interval:
        temp_data = data.filter(
            func.extract('year', func.age(Child.date_of_birth)).label('age').between(a, b)
        )
        group_count[f'{a}-{b}'] = [temp_data.filter(Child.gender == "P").count(),
                                    temp_data.filter(Child.gender == "L").count()]
        
        name_in_interval.append(temp_data.all())
    
    total_sum = [sum(i) for i in group_count.values()]
            
    return render_template('data-kb.html', selected_date = session.get('selected_date'), headings=headings, group_count=group_count, total_sum=total_sum, name_in_interval=name_in_interval, list_rw=list_rw, selected_rw=session.get('selected_rw'), role = current_user.role.name)


@app.route('/recap-excel', methods=['POST'])
def recap_excel():
    output = BytesIO()
    wb = xlsxwriter.Workbook(output)
    ws = wb.add_worksheet()
    
    # Create Header
    header = ('Gender', '0 sampai 2 tahun', '3 sampai 6 tahun', '7 sampai 10 tahun', '11 sampai 18 tahun', '19 sampai 24 tahun',)
    ws.merge_range('A1:F1', session['selected_date'])
    ws.write_row('A2', header, format(wb))
    
    wb.close()
    output.seek(0)
    
    return send_file(output, as_attachment=True, download_name=f"{session.get('selected_date')}.xlsx", mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

#---------------------------------------- ADMIN PROPERTY ----------------------------------------#
@app.route('/user-management', methods=['GET', 'POST'])
@admin_required
def user_management():
    headings = ('No','Username', 'Email', 'Role', 'Edit Role', 'Remove User',)
    filter = request.args.get('search')
    
    if filter:
    
        # Dynamically create a filter for each column to check if any column contains 'address' as a value
        filters = []
        
        for column in User.__table__.columns:
            if column.type.python_type == str:  # Only check string columns
                filters.append(getattr(User, column.name).like(f'%{filter}%'))
                
        # Combine the filters with OR
        query = db.session.query(User).filter(or_(*filters))

        # Execute the query
        data = query.order_by(User.uid)
    
    else:
        data = User.query.order_by(User.uid)
        
    # Set Role Option
    roles =[i for i in Role._member_map_]
    if role_name() != 'SUPERADMIN':          # SUPERADMIN wont show if the user isnt SUPERADMIN
        roles.pop(roles.index('SUPERADMIN'))
        data = data.filter(User.role != 'SUPERADMIN')
        
    data = data.all()

    return render_template('user-management.html', headings=headings, data=data, roles=roles)

@app.route('/user-management/delete/<uid>', methods=['POST'])
def user_management_delete(uid):
    user = User.query.get_or_404(uid)
    
    db.session.delete(user)
    db.session.commit()
    
    return redirect('/user-management')

@app.route('/user-management/edit/<uid>', methods=['POST'])
def user_management_edit(uid):
    user = User.query.get_or_404(uid)
    
    user.role = str(request.form.get('role'))
    db.session.commit()
    
    return redirect('/user-management')

#---------------- Backup data ----------------#
@app.route('/backup', methods=['GET', 'POST'])
@super_admin_requred
def backup():
    backup_date = Backup.query.first()
    
    return render_template('backup.html', backup_date=backup_date)

@app.route('/backup/child', methods=['POST'])
def backup_child():
    # Query all data
    data = Child.query.all()
    
    # Convert the data into a DataFrame
    columns = ('id', 'name', 'nik', 'gender', 'date_of_birth', 'parrent', 'address', 'rt', 'rw', 'akte', 'kia', 'ktp',)
    df = pd.DataFrame([(d.id, d.name, d.nik, d.gender.name, d.date_of_birth, d.parrent, d.address, d.rt, d.rw, d.akte.name, d.kia.name, d.ktp.name) for d in data], columns= columns)
    
    # Create an Excel file in memory
    output = BytesIO()
    writer = pd.ExcelWriter(output, engine='openpyxl')
    df.to_excel(writer, index=False, sheet_name='Child')
    writer.close()
    output.seek(0)
    
    # Create Title for backup
    title = datetime.utcnow() + timedelta(hours=7)
    title = title.strftime("%Y-%m-%d %H:%M:%S")
    
    # Set last Backup Date
    backup = Backup.query.first()
    backup.child_date = title
    db.session.commit()
    
    return send_file(output, download_name=f'Backup Child {title}.xlsx', as_attachment=True, mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

@app.route('/backup/user', methods=['POST'])
def backup_user():
    # Query all data
    data = User.query.all()
    
    # Convert the data into a DataFrame
    columns = ('uid', 'username', 'email', 'password', 'role',)
    df = pd.DataFrame([(d.uid, d.username, d.email, d.password, d.role.name) for d in data], columns= columns)
    
    # Create an Excel file in memory
    output = BytesIO()
    writer = pd.ExcelWriter(output, engine='openpyxl')
    df.to_excel(writer, index=False, sheet_name='Child')
    writer.close()
    output.seek(0)
    
    # Create Title for backup
    title = datetime.utcnow() + timedelta(hours=7)
    title = title.strftime("%Y-%m-%d %H:%M:%S")
    
    # Set last Backup Date
    backup = Backup.query.first()
    backup.user_date = title
    db.session.commit()
    
    return send_file(output, download_name=f'Backup User {title}.xlsx', as_attachment=True, mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

@app.route('/restore/child', methods=['POST'])
def restore_child():
    file = request.files.get('file')
    excel_file = pd.read_excel(file)
    
    # Delet all row
    Child.query.delete()
    
    # Restore all data to Database
    for index, row in excel_file.iterrows():
        restore = Child(id = row['id'], parrent=row['parrent'], name=row['name'], nik=row['nik'], gender=row['gender'], address=row['address'], date_of_birth=row['date_of_birth'], rt=row['rt'], rw=row['rw'], akte=row['akte'], kia=row['kia'], ktp=row['ktp'])
        db.session.add(restore)
        
    db.session.commit()
    
    # Get the maximum primary key value
    max_id = db.session.execute(db.text("SELECT MAX(id) FROM child")).scalar()

    if max_id is not None:
        # Reset the sequence to start from the max id + 1
        db.session.execute(db.text(f"SELECT setval('child_id_seq', {max_id})"))
        db.session.commit()
    
    return redirect('/backup')

@app.route('/restore/user', methods=['POST'])
def restore_user():
    file = request.files.get('file')
    excel_file = pd.read_excel(file)
    
    # Delet all row
    User.query.delete()
    
    # Restore all data to Database
    for index, row in excel_file.iterrows():
        restore = User(uid = row['uid'], username = row['username'], email=row['email'], password=row['password'], role=row['role'])
        db.session.add(restore)
    
    db.session.commit()
    
    # Get the maximum primary key value
    max_id = db.session.execute(text("SELECT MAX(uid) FROM public.user")).scalar()
    
    if max_id is not None:
        # Reset the sequence to start from the max id + 1
        db.session.execute(text(f"SELECT setval('user_uid_seq', {max_id})"))
        db.session.commit()
    
    return redirect('/backup')

@app.route('/histogram.png')
@login_required
def histogram():
    matplotlib.use('agg')
    access = local_access()
    
    selected_date = datetime.now() if not session.get('selected_date') else python_date(session.get('selected_date'))
    
    if access:
        childs = Child.query.filter_by(rw=access).all()

    else:
        childs = Child.query.all()
        
    
    # Data dari list
    data = []
    
    for child in childs:
        age =  selected_date.year - child.date_of_birth.year
        # Koreksi jika ulang tahun belum terjadi tahun ini
        if (selected_date.month, selected_date.day) < (child.date_of_birth.month, child.date_of_birth.day):
            age -= 1
        # Tambahkan usia ke list
        data.append(age)

    # Membuat histogram
    plt.figure(figsize=(10, 6))
    plt.hist(data, bins=20, edgecolor='black' ,color='blue', alpha=0.7)
    plt.title('Banyaknya distribusi berdasarkan umur')
    plt.ylabel('Total')
    plt.xlabel('Umur')
    
    # Save plot ke dalam memori buffer
    img = BytesIO()
    plt.savefig(img, format='png')
    img.seek(0)
    plt.close()
    
    # Mengembalikan gambar sebagai respon
    return Response(img.getvalue(), mimetype='image/png')

@app.route('/histogram')
def cek_histogram():
    return render_template('cek-histogram.html')
    
@app.route('/test')
def test():
    access = local_access()
    group_count = {}
    name_in_interval = []
    interval = ((0,2), (3, 6), (7, 10), (11, 18), (19,24))
    data = SESSION.query(
        Child.name,
        Child.date_of_birth,
        Child.rw,
        func.extract('year', func.age(Child.date_of_birth)).label('age') 
    ).order_by(Child.name)
    
    data = python_date(session.get('selected_date', datetime.now().strftime("%Y-%m-%d")))
    
    if access:
        data = data.filter(Child.rw == access)
    for a, b in interval:
        temp_data = data.filter(
            func.extract('year', func.age(Child.date_of_birth)).label('age').between(a, b)
        )
        group_count[f'{a}-{b}'] = [temp_data.filter(Child.gender == "P").count(),
                                    temp_data.filter(Child.gender == "L").count()]
        
        name_in_interval.append(temp_data.all())
    
    total_sum = [sum(i) for i in group_count.values()]
    
    return 'n'

@app.route('/gethash')
def gethash():
    password = 'user'

    password = bcrypt.generate_password_hash(password).decode('utf-8')
    
    return 'nothing'

#---------------------------------------- DASHBOARD STUFF ----------------------------------------#
@app.route('/dashboard')
def dashboard():
    data = [randint(1, 100) for _ in range(100)]

    # Generate histogram data: bins and counts
    bin_size = 10
    bins = list(range(0, 101, bin_size))
    histogram_data = [0] * len(bins)
    
    for value in data:
        for i in range(len(bins)):
            if value < bins[i]:
                histogram_data[i - 1] += 1
                break
            
    return render_template('dashboard.html', bins=bins, counts=histogram_data)

#---------------------------------- Database Modification Track ----------------------------------#
# MAX_LOG_ENTRIES = 100_000

# def cleanup_audit_log():
#     log_count = db.session.query(AuditLog).count()
#     if log_count > MAX_LOG_ENTRIES:
#         # Hitung jumlah entri yang perlu dihapus
#         excess_logs = log_count - MAX_LOG_ENTRIES
#         # Pilih dan hapus entri yang paling lama
#         db.session.query(AuditLog).order_by(AuditLog.id).limit(excess_logs).delete(synchronize_session=False)
#         db.session.commit()

# Buat event listener untuk setiap operasi yang ingin dilacak

#------------- CHILD DB TRACKING -------------#
# @event.listens_for(Child, 'before_insert')
# def before_child_insert(mapper, connection, target):
#     audit = AuditLog(
#         table_name='Child',
#         operation='INSERT',
#         new_data=str(target.__dict__)
#     )
#     db.session.add(audit)

# @event.listens_for(Child, 'before_update')
# def before_child_update(mapper, connection, target):
#     # Ambil state sebelum update
#     old_data = db.session.query(Child).get(target.id)
#     print(old_data.gender)
#     print(target.gender)
#     audit = AuditLog(
#         table_name='Child',
#         operation='UPDATE',
#         old_data=str(old_data.__dict__),
#         new_data=str(target.__dict__)
#     )
#     db.session.add(audit)

# @event.listens_for(Child, 'before_delete')
# def before_child_delete(mapper, connection, target):
#     audit = AuditLog(
#         table_name='Child',
#         operation='DELETE',
#         old_data=str(target.__dict__)
#     )
    
#     db.session.add(audit)
    
# #------------- USER DB TRACKING -------------#
# @event.listens_for(User, 'before_insert')
# def before_user_insert(mapper, connection, target):
#     audit = AuditLog(
#         table_name='User',
#         operation='INSERT',
#         new_data=str(target.__dict__)
#     )
#     db.session.add(audit)

# @event.listens_for(User, 'before_update')
# def before_user_update(mapper, connection, target):
#     # Ambil state sebelum update
#     old_data = db.session.query(User).get(target.uid)
#     audit = AuditLog(
#         table_name='User',
#         operation='UPDATE',
#         old_data=str(old_data.__dict__),
#         new_data=str(target.__dict__)
#     )
#     db.session.add(audit)

# @event.listens_for(User, 'before_delete')
# def before_user_delete(mapper, connection, target):
#     audit = AuditLog(
#         table_name='User',
#         operation='DELETE',
#         old_data=str(target.__dict__)
#     )
#     db.session.add(audit)
    


