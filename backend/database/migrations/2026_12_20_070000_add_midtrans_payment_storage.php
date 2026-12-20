<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pembayaran', function (Blueprint $table) {
            $table->string('payment_provider', 20)->default('manual');
        });

        Schema::create('transaksi_midtrans', function (Blueprint $table) {
            $table->id('id_transaksi_midtrans');
            $table->unsignedBigInteger('id_pembayaran');
            $table->string('midtrans_order_id', 50)->unique();
            $table->string('transaction_id', 64)->nullable()->unique();
            $table->unsignedInteger('gross_amount');
            $table->string('currency', 3)->default('IDR');
            $table->boolean('is_production')->default(false);
            $table->text('snap_token')->nullable();
            $table->text('redirect_url')->nullable();
            $table->string('payment_type', 50)->nullable();
            // Midtrans belum menetapkan status saat pelanggan baru memperoleh Snap Token.
            $table->string('transaction_status', 50)->nullable();
            $table->string('fraud_status', 30)->nullable();
            $table->dateTime('paid_at')->nullable();
            $table->dateTime('expires_at')->nullable();
            $table->dateTime('snap_expires_at')->nullable();
            $table->dateTime('last_synced_at')->nullable();
            $table->timestamps();

            $table->foreign('id_pembayaran')->references('id_pembayaran')->on('pembayaran')->cascadeOnDelete();
            $table->index(['id_pembayaran', 'transaction_status'], 'midtrans_payment_status_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('transaksi_midtrans');

        Schema::table('pembayaran', function (Blueprint $table) {
            $table->dropColumn('payment_provider');
        });
    }
};
