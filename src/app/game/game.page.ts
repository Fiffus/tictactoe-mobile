import {Component,signal} from '@angular/core';
import {CommonModule} from '@angular/common';
import {IonHeader, IonToolbar, IonTitle, IonContent} from '@ionic/angular';

@Component({
    selector: 'app-game',
    templateUrl: './game.page.html',
    styleUrls: ['./game.page.scss'],
    standalone: true,
    imports: [CommonModule, IonHeader, IonToolbar, IonTitle, IonContent],
})
export class GamePage {
    readonly boardSize = signal<number>(3);
};

    