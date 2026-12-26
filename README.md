# Fingerprint Recognition Using a Siamese Neural Network

Undergraduate thesis: **Optimization of Fingerprint Recognition System Performance on Optical Fingerprint Sensor Using Siamese Neural Network (SNN)**.

## Background

The AS608 optical fingerprint sensor often fails to recognize dry, wet, or oily fingers. This project replaces its built-in matching with an AI model running on a laptop, then compares both methods under the same conditions.

## Features

- Raw fingerprint image capture from the AS608 through an ESP32
- Image preprocessing before recognition
- Fingerprint identification using an SNN with an EfficientNet-B0 backbone
- Web dashboard for data collection, registration, and identification
- Side-by-side comparison of the SNN and the sensor's internal algorithm
- Access logs and performance evaluation pages

## System Overview

![Schematic](frontend/public/images/skripsi-schematic.webp)

The ESP32 reads the image from the sensor and sends it to the laptop over USB. The laptop processes the image, identifies the user, stores the result, and shows it on the dashboard.

## Hardware

![Hardware](frontend/public/images/skripsi-hardware.webp)

| Component                     | Function                                  |
| ----------------------------- | ----------------------------------------- |
| ESP32-WROOM-32U               | Sensor interface and serial communication |
| AS608                         | Optical fingerprint sensor                |
| Capacitors                    | Power filtering for the sensor            |
| Perfboard and terminal blocks | Assembly                                  |
| USB cable                     | Power and data                            |

| AS608 pin | ESP32 pin     |
| --------- | ------------- |
| VCC       | 3V3           |
| GND       | GND           |
| TX        | GPIO 16 (RX2) |
| RX        | GPIO 17 (TX2) |

## 3D Casing

![3D casing](frontend/public/images/skripsi-3dcasing.webp)

A custom 3D-printed enclosure that holds the board and keeps the sensor accessible from the front.

## Web Dashboard

![Dashboard](frontend/public/images/skripsi-dashboard.webp)

## Results

System testing with 10 participants under four finger conditions (normal, dry, wet, oily):

| Metric                          | SNN   | AS608 internal |
| ------------------------------- | ----- | -------------- |
| Average accuracy                | 87.5% | 66.25%         |
| Registered users rejected (FRR) | 25%   | 67.5%          |
| Wrong users accepted (FAR)      | 0%    | 0%             |

The SNN is more reliable in non-ideal finger conditions.

## Tech Stack

- **Firmware:** C++ (Arduino IDE)
- **Model:** Python, PyTorch, Google Colab
- **Backend:** FastAPI, SQLAlchemy, SQLite, OpenCV, PySerial
- **Frontend:** Next.js, React, Tailwind CSS, Chart.js
- **Schematic:** Cirkit Designer
- **3D Casing:** Fusion 360

## Repository Structure

```
├── firmware (ESP32)/   # ESP32 sketch
├── google colab/       # Model training notebook
├── hardware/           # Serial communication and image filtering
├── frontend/           # Next.js dashboard
├── public/images/      # README images
├── main.py             # FastAPI backend
├── model_snn.py        # SNN encoder definition
└── LICENSE
```

## Getting Started

1. **Firmware:** upload `ESP32_to_Laptop.ino` with Arduino IDE.
2. **Model:** place the trained `best_model_snn.pth` in the root folder.
3. **Serial port:** set `port_name` in `hardware/serial_worker.py` (default `COM4`, 115200 baud).
4. **Backend:**

```bash
pip install fastapi uvicorn sqlalchemy pydantic pyserial opencv-python numpy pillow torch torchvision
uvicorn main:app --reload
```

5. **Frontend:**

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Privacy

The dataset, database, and trained model are not included because they contain or derive from participants' biometric data.

## License

MIT License. See [LICENSE](LICENSE).
