# model_snn.py
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision import models


class EfficientNetB0Encoder(nn.Module):
    def __init__(self, embed_dim=256, dropout=0.30, pretrained=False):
        super().__init__()
        weights = models.EfficientNet_B0_Weights.IMAGENET1K_V1 if pretrained else None
        net = models.efficientnet_b0(weights=weights)
        if pretrained:
            print("[INFO] Memuat bobot ImageNet pretrained.")
        self.backbone = net.features
        self.pool = nn.AdaptiveAvgPool2d((1, 1))
        self.head = nn.Sequential(
            nn.Flatten(),
            nn.Linear(1280, 512),
            nn.BatchNorm1d(512),
            nn.GELU(),
            nn.Dropout(p=dropout),
            nn.Linear(512, embed_dim),
            nn.BatchNorm1d(embed_dim),
        )

    def forward(self, x):
        x = self.backbone(x)
        x = self.pool(x)
        x = self.head(x)
        return F.normalize(x, p=2, dim=1)

    # Tambahkan metode ini agar selaras dengan pemanggilan di Fase Inferensi
    def extract_features(self, x):
        return self.forward(x)
