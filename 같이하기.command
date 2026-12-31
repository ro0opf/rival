#!/bin/bash
# 더블클릭하면 "같이 하기" 서버가 켜지고 브라우저가 열린다. 창을 닫으면 꺼진다.
cd "$(dirname "$0")" && exec /usr/bin/python3 server.py
