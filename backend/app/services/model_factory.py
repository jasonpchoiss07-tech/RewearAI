"""Model architecture factory.

Builds a transfer-learning classifier for the three clothing-condition classes.
Shared by both the training pipeline and the inference service so the
architecture is guaranteed to match the saved checkpoints.

Supported backbones:
  - mobilenet_v2   (initial baseline)
  - resnet18       (alternative candidate)
  - efficientnet_b0 (alternative candidate)
"""
from __future__ import annotations

import torch
import torch.nn as nn
from torchvision import models

SUPPORTED_BACKBONES = {"mobilenet_v2", "resnet18", "efficientnet_b0"}


def build_model(
    backbone: str = "mobilenet_v2",
    num_classes: int = 3,
    pretrained: bool = True,
) -> nn.Module:
    """Create a classifier with its final layer replaced for `num_classes`.

    `pretrained` loads ImageNet weights (used for training). During inference
    we build with pretrained=False and load our own checkpoint instead.
    """
    backbone = backbone.lower()
    if backbone not in SUPPORTED_BACKBONES:
        raise ValueError(
            f"Unsupported backbone '{backbone}'. "
            f"Choose one of {sorted(SUPPORTED_BACKBONES)}."
        )

    if backbone == "mobilenet_v2":
        weights = models.MobileNet_V2_Weights.DEFAULT if pretrained else None
        model = models.mobilenet_v2(weights=weights)
        in_features = model.classifier[-1].in_features
        model.classifier[-1] = nn.Linear(in_features, num_classes)

    elif backbone == "resnet18":
        weights = models.ResNet18_Weights.DEFAULT if pretrained else None
        model = models.resnet18(weights=weights)
        in_features = model.fc.in_features
        model.fc = nn.Linear(in_features, num_classes)

    else:  # efficientnet_b0
        weights = models.EfficientNet_B0_Weights.DEFAULT if pretrained else None
        model = models.efficientnet_b0(weights=weights)
        in_features = model.classifier[-1].in_features
        model.classifier[-1] = nn.Linear(in_features, num_classes)

    return model


def freeze_backbone(model: nn.Module, backbone: str) -> None:
    """Freeze feature-extraction layers, leaving only the classifier head
    trainable. Used for the initial training stage before optional fine-tuning.
    """
    backbone = backbone.lower()
    for param in model.parameters():
        param.requires_grad = False

    if backbone in {"mobilenet_v2", "efficientnet_b0"}:
        head = model.classifier
    else:  # resnet18
        head = model.fc

    for param in head.parameters():
        param.requires_grad = True


def count_trainable_params(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters() if p.requires_grad)
