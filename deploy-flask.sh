#!/bin/bash
# ===============================================
# Auto Deployment Script for Flask + Nginx + Certbot
# ===============================================

# --- Variabel konfigurasi ---
APP_NAME="Deploy-azure"                           # Nama aplikasi
DOMAIN="nextgen.cipamokolandataku.com"       # Domain utama
GIT_REPO="https://github.com/Azriel1605/Deploy-azure.git" # Ganti dengan URL GitHub kamu

APP_DIR="/var/www/$APP_NAME"
BACKEND_DIR="$APP_DIR/backend"
FRONTEND_DIR="$APP_DIR/frontend"            # Sesuaikan kalau berbeda
SERVICE_FILE="/etc/systemd/system/$APP_NAME.service"
SOCK_FILE="$BACKEND_DIR/$APP_NAME.sock"
PYTHON_ENV="$BACKEND_DIR/venv"

START_PORT=8000
END_PORT=9000
FREE_PORT=0

for ((port=$START_PORT; port<=$END_PORT; port++)); do
  # Check if the port is in use
  if ! ss -tuln | awk '{print $5}' | grep -q ":$port$"; then
    FREE_PORT=$port
    break
  fi
done

# --- Update dan install dependensi ---
echo "=== Update dan install dependensi ==="
sudo apt update && sudo apt upgrade -y
sudo apt install -y git python3 python3-venv python3-pip nginx certbot python3-certbot-nginx

# --- Clone repository ---
echo "=== Clone repository dari GitHub ==="
if [ ! -d "$APP_DIR" ]; then
    sudo git clone "$GIT_REPO" "$APP_DIR"
else
    echo "Folder $APP_DIR sudah ada, update repo..."
    cd "$APP_DIR" && sudo git pull
fi

# --- Setup backend ---
echo "=== Setup backend Flask ==="
cd "$BACKEND_DIR"
python3 -m venv venv
source "$PYTHON_ENV/bin/activate"
pip install -r requirements.txt
pip install gunicorn
deactivate

# --- Buat service systemd ---
echo "=== Membuat service systemd: $APP_NAME ==="
sudo bash -c "cat > $SERVICE_FILE" <<EOF
[Unit]
Description=$APP_NAME Flask App
After=network.target

[Service]
User=root
Group=www-data
WorkingDirectory=$BACKEND_DIR
Environment="PATH=$PYTHON_ENV/bin"
ExecStart=$PYTHON_ENV/bin/gunicorn --workers 3 --bind unix:$SOCK_FILE app:app

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable "$APP_NAME"
sudo systemctl restart "$APP_NAME"
sudo systemctl status "$APP_NAME" --no-pager

# --- Setup frontend (jika ada) ---
if [ -d "$FRONTEND_DIR" ]; then
    echo "=== Build frontend ==="
    cd "$FRONTEND_DIR"
    sudo npm install
    sudo npm run build
    FRONTEND_DIST="$FRONTEND_DIR/dist"
else
    FRONTEND_DIST="$APP_DIR/dist"
fi

# --- Setup Nginx ---
echo "=== Setup Nginx untuk domain $DOMAIN ==="
NGINX_CONF="/etc/nginx/sites-available/$APP_NAME"
sudo bash -c "cat > $NGINX_CONF" <<EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;

    root $FRONTEND_DIST;
    index index.html;

    location / {
        try_files \$uri /index.html;
    }

    location /api {
        proxy_pass http://unix:$SOCK_FILE;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }
}
EOF

sudo ln -sf "$NGINX_CONF" /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl restart nginx

# --- Setup SSL ---
echo "=== Mengaktifkan SSL dengan Certbot ==="
sudo certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos -m admin@$DOMAIN
sudo systemctl enable certbot.timer
sudo systemctl status certbot.timer --no-pager

# --- Selesai ---
echo "==============================================="
echo "DEPLOYMENT SELESAI!"
echo "Aplikasi Flask aktif di: https://$DOMAIN"
echo "Service systemd: $APP_NAME"
echo "Directory aplikasi: $APP_DIR"
echo "==============================================="
